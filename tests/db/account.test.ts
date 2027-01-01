import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { creators, entitlements, recipes, session, uploads, user, verification } from '@/db/schema'
import { createDeletionToken, deleteAccount, deletionTokenUser } from '@/lib/dal/account'
import { recordUpload } from '@/lib/dal/uploads'
import { db } from '@/lib/db'
import { getObject, putObject } from '@/lib/storage'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const closeRecipientAccount = vi.hoisted(() => vi.fn())
vi.mock('@/lib/stripe/connect', () => ({ closeRecipientAccount }))
const cancelSubscription = vi.hoisted(() => vi.fn())
vi.mock('@/lib/stripe/subscriptions', () => ({ cancelSubscription }))

beforeEach(() => {
  closeRecipientAccount.mockReset()
  closeRecipientAccount.mockResolvedValue(undefined)
  cancelSubscription.mockReset()
  cancelSubscription.mockResolvedValue(undefined)
})

/** `buyerId` subscribes to a vault of `creatorId`. Returns the subscription id. */
async function subscribe(buyerId: string, creatorId: string, status: 'active' | 'canceled' = 'active') {
  const product = await makeProduct(creatorId, [], { type: 'subscription', interval: 'month' })
  const id = `sub_${crypto.randomUUID().slice(0, 14)}`
  await db.insert(entitlements).values({ buyerId, productId: product.id, stripeSubscriptionId: id, status })
  return id
}

async function storeFile(creatorId: string, kind: string, { tracked = true } = {}) {
  const path = `${creatorId}/${kind}/${crypto.randomUUID()}.webp`
  if (tracked) await recordUpload({ id: creatorId }, path)
  await putObject(path, Buffer.from('img'), 'image/webp')
  return path
}
const stored = async (path: string) => (await getObject(path)) !== null

describe('confirmation token', () => {
  it('works once per request: a new token replaces the old one', async () => {
    const me = await makeCreator()
    const first = await createDeletionToken(me.viewer)
    expect(await deletionTokenUser(first)).toBe(me.viewer.id)
    const second = await createDeletionToken(me.viewer)
    expect(await deletionTokenUser(first)).toBeNull()
    expect(await deletionTokenUser(second)).toBe(me.viewer.id)
  })

  it('expires, and is stored only as a hash', async () => {
    const me = await makeCreator()
    const token = await createDeletionToken(me.viewer)
    const rows = await db.select().from(verification).where(eq(verification.value, me.viewer.id))
    expect(rows.some((r) => r.identifier.includes(token))).toBe(false)
    await db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verification.value, me.viewer.id))
    expect(await deletionTokenUser(token)).toBeNull()
  })

  it('rejects unknown tokens', async () => {
    expect(await deletionTokenUser('not-a-token')).toBeNull()
  })
})

describe('deleting an account', () => {
  it('removes the creator, their content and every file, and frees the handle', async () => {
    const me = await makeCreator({ stripeAccountId: 'acct_test_delete' })
    const other = await makeCreator()
    const avatar = await storeFile(me.id, 'avatar')
    const oldPhoto = await storeFile(me.id, 'recipe', { tracked: false }) // uploaded before tracking existed
    const unsaved = await storeFile(me.id, 'recipe')
    const othersFile = await storeFile(other.id, 'recipe')
    await db.update(creators).set({ avatarPath: avatar }).where(eq(creators.id, me.id))
    const r = await makeRecipe(me.id, { photoPath: oldPhoto })
    await makeProduct(me.id, [{ recipeId: r.id }])
    await createDeletionToken(me.viewer)

    const result = await deleteAccount(me.viewer.id)
    expect(result).toEqual({
      ok: true,
      account: { email: me.viewer.email, creator: { id: me.id, handle: me.handle }, reviewedProductIds: [] },
    })
    expect(closeRecipientAccount).toHaveBeenCalledWith('acct_test_delete')

    expect(await db.select().from(user).where(eq(user.id, me.viewer.id))).toHaveLength(0)
    expect(await db.select().from(creators).where(eq(creators.handle, me.handle))).toHaveLength(0)
    expect(await db.select().from(recipes).where(eq(recipes.creatorId, me.id))).toHaveLength(0)
    expect(await db.select().from(verification).where(eq(verification.value, me.viewer.id))).toHaveLength(0)
    for (const path of [avatar, oldPhoto, unsaved]) expect(await stored(path)).toBe(false)
    expect(await db.select().from(uploads).where(eq(uploads.creatorId, me.id))).toHaveLength(0)
    expect(await stored(othersFile)).toBe(true)
  })

  it('signs the user out everywhere', async () => {
    const me = await makeCreator()
    await db
      .insert(session)
      .values({ userId: me.viewer.id, token: crypto.randomUUID(), expiresAt: new Date(Date.now() + 60_000) })
    await deleteAccount(me.viewer.id)
    expect(await db.select().from(session).where(eq(session.userId, me.viewer.id))).toHaveLength(0)
  })

  it('stops, deleting nothing, when Stripe refuses to close the payout account', async () => {
    closeRecipientAccount.mockRejectedValue(Object.assign(new Error('balance'), { code: 'account_has_balance' }))
    const me = await makeCreator({ stripeAccountId: 'acct_test_balance' })
    const avatar = await storeFile(me.id, 'avatar')
    expect(await deleteAccount(me.viewer.id)).toEqual({ ok: false, error: 'payoutsOpen' })
    expect(await db.select().from(creators).where(eq(creators.id, me.id))).toHaveLength(1)
    expect(await stored(avatar)).toBe(true)
  })

  it("cancels the user's subscriptions and, for a creator, their subscribers'", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const mine = await subscribe(me.viewer.id, other.id)
    const theirs = await subscribe(other.viewer.id, me.id)
    await subscribe(me.viewer.id, other.id, 'canceled')
    const unrelated = await subscribe(other.viewer.id, other.id)

    expect((await deleteAccount(me.viewer.id)).ok).toBe(true)
    expect(cancelSubscription.mock.calls.map(([id]) => id).sort()).toEqual([mine, theirs].sort())
    expect(cancelSubscription).not.toHaveBeenCalledWith(unrelated)
  })

  it('stops, deleting nothing, when a subscription cannot be canceled', async () => {
    cancelSubscription.mockRejectedValue(new Error('Stripe is down'))
    const me = await makeCreator()
    await subscribe(me.viewer.id, (await makeCreator()).id)
    expect(await deleteAccount(me.viewer.id)).toEqual({ ok: false, error: 'subscriptionsOpen' })
    expect(await db.select().from(user).where(eq(user.id, me.viewer.id))).toHaveLength(1)
  })

  it('a second tap finds nothing to delete', async () => {
    const me = await makeCreator()
    await deleteAccount(me.viewer.id)
    expect(await deleteAccount(me.viewer.id)).toEqual({ ok: true, account: null })
  })
})

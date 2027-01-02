import { eq, inArray, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { creators, entitlements, productRecipes, recipeOpens, reviews, user } from '@/db/schema'
import { listReviews, setReviewHidden } from '@/lib/dal/admin'
import { claimNewRecipes, claimPayoutReminders } from '@/lib/dal/notices'
import { saveProduct } from '@/lib/dal/products'
import { getReviewState, listOwnReviews, listPublicReviews, replyToReview, saveReview } from '@/lib/dal/reviews'
import { db } from '@/lib/db'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)

async function buyer() {
  const [row] = await db
    .insert(user)
    .values({ email: `b-${uid()}@test.cookdrop.app` })
    .returning({ id: user.id, email: user.email })
  return row!
}

/** A cookbook with `count` recipes and a buyer who owns it and opened `opened` of them. */
async function owned({ count = 4, opened = 3 } = {}) {
  const creator = await makeCreator()
  const recipes = await Promise.all(Array.from({ length: count }, () => makeRecipe(creator.id)))
  const product = await makeProduct(
    creator.id,
    recipes.map((r) => ({ recipeId: r.id })),
  )
  const me = await buyer()
  await db.insert(entitlements).values({ buyerId: me.id, productId: product.id })
  if (opened > 0) {
    await db.insert(recipeOpens).values(recipes.slice(0, opened).map((r) => ({ buyerId: me.id, recipeId: r.id })))
  }
  return { creator, product, me, recipes }
}

const review = (productId: string, rating = 5, body: string | null = 'Great') => ({ productId, rating, body })

describe('reviews', () => {
  it('need open access and 3 opened recipes (or all, when there are fewer)', async () => {
    const early = await owned({ opened: 2 })
    expect(await getReviewState(early.me.id, early.product.id)).toMatchObject({
      opened: 2,
      needed: 3,
      canReview: false,
    })
    expect(await saveReview(early.me.id, review(early.product.id))).toEqual({ ok: false, error: 'reviewNotYet' })

    const small = await owned({ count: 2, opened: 2 })
    expect(await getReviewState(small.me.id, small.product.id)).toMatchObject({ needed: 2, canReview: true })

    const stranger = await buyer()
    expect(await saveReview(stranger.id, review(early.product.id))).toEqual({ ok: false, error: 'notFound' })

    const ended = await owned()
    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, ended.me.id))
    expect(await saveReview(ended.me.id, review(ended.product.id))).toEqual({ ok: false, error: 'notFound' })
  })

  it('keep one review per buyer: sending again updates it and keeps the reply', async () => {
    const { creator, product, me } = await owned()
    expect(await saveReview(me.id, review(product.id, 4, 'Good'))).toEqual({ ok: true })
    const [first] = await listOwnReviews(creator)
    expect(await replyToReview(creator, first!.id, 'Thank you!')).toBe(product.id)
    expect(await saveReview(me.id, review(product.id, 5, null))).toEqual({ ok: true })

    const rows = await db.select().from(reviews).where(eq(reviews.productId, product.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ rating: 5, body: null, creatorReply: 'Thank you!' })
    expect((await getReviewState(me.id, product.id)).review).toEqual({ rating: 5, body: null })
  })

  it('let only the product’s creator reply, once', async () => {
    const { creator, product, me } = await owned()
    await saveReview(me.id, review(product.id))
    const [row] = await listOwnReviews(creator)
    const other = await makeCreator()
    expect(await listOwnReviews(other)).toEqual([])
    expect(await replyToReview(other, row!.id, 'Not mine')).toBeNull()
    expect(await replyToReview(creator, row!.id, 'Thanks')).toBe(product.id)
    expect(await replyToReview(creator, row!.id, 'Edited')).toBeNull()
    expect((await listPublicReviews(product.id)).latest[0]?.creatorReply).toBe('Thanks')
  })

  it('show the average and latest visible reviews only; admins hide and unhide', async () => {
    const { product, me, recipes } = await owned()
    const second = await buyer()
    await db.insert(entitlements).values({ buyerId: second.id, productId: product.id })
    await db.insert(recipeOpens).values(recipes.slice(0, 3).map((r) => ({ buyerId: second.id, recipeId: r.id })))
    await saveReview(me.id, review(product.id, 5, 'Loved it'))
    await saveReview(second.id, review(product.id, 2, 'Spam link'))
    expect(await listPublicReviews(product.id)).toMatchObject({ count: 2, average: 3.5 })
    // No buyer details ever reach the public list.
    expect(Object.keys((await listPublicReviews(product.id)).latest[0]!)).toEqual([
      'id',
      'rating',
      'body',
      'creatorReply',
      'createdAt',
    ])

    const [spam] = await db.select().from(reviews).where(eq(reviews.buyerId, second.id))
    const admin = { id: me.id, email: me.email, role: 'admin' as const }
    await expect(setReviewHidden({ ...admin, role: 'buyer' }, spam!.id, true)).rejects.toThrow('Admins only')
    expect(await setReviewHidden(admin, spam!.id, true)).toBe(product.id)
    expect(await listPublicReviews(product.id)).toMatchObject({ count: 1, average: 5 })
    expect((await listReviews(admin)).find((r) => r.id === spam!.id)?.isHidden).toBe(true)
    await setReviewHidden(admin, spam!.id, false)
    expect((await listPublicReviews(product.id)).count).toBe(2)
  })
})

describe('payout reminders', () => {
  it('go once to creators 24 h to 14 days old whose payouts are not ready', async () => {
    const backdate = (id: string, hours: number) =>
      db
        .update(creators)
        .set({ createdAt: sql`now() - make_interval(hours => ${hours}::int)` })
        .where(eq(creators.id, id))
    const due = await makeCreator({ payoutStatus: 'action_required' })
    const fresh = await makeCreator({ payoutStatus: 'none' })
    const old = await makeCreator({ payoutStatus: 'none' })
    const ready = await makeCreator({ payoutStatus: 'ready' })
    const suspended = await makeCreator({ payoutStatus: 'none', status: 'suspended' })
    await backdate(due.id, 30)
    await backdate(fresh.id, 2)
    await backdate(old.id, 24 * 20)
    await backdate(ready.id, 30)
    await backdate(suspended.id, 30)

    const mine = (list: { email: string }[]) =>
      list.map((c) => c.email).filter((e) => [due, fresh, old, ready, suspended].some((c) => c.viewer.email === e))
    await db.update(user).set({ locale: 'de' }).where(eq(user.id, due.viewer.id))
    const claimed = await claimPayoutReminders()
    expect(mine(claimed)).toEqual([due.viewer.email])
    expect(claimed.find((c) => c.email === due.viewer.email)?.locale).toBe('de')
    expect(mine(await claimPayoutReminders())).toEqual([])
  })
})

describe('new recipes digest', () => {
  async function vault() {
    const creator = await makeCreator()
    const old = await makeRecipe(creator.id, { title: 'Old soup' })
    const product = await makeProduct(creator.id, [{ recipeId: old.id }], {
      type: 'subscription',
      interval: 'month',
      priceCents: 699,
    })
    const subscriber = await buyer()
    const lapsed = await buyer()
    await db.insert(entitlements).values([
      { buyerId: subscriber.id, productId: product.id, currentPeriodEnd: new Date(Date.now() + 86_400_000) },
      { buyerId: lapsed.id, productId: product.id, status: 'canceled' },
    ])
    return { creator, old, product, subscriber }
  }
  const ofVault = async (productId: string) => (await claimNewRecipes()).find((v) => v.id === productId)

  it('lists newly published recipes once, to subscribers with open access', async () => {
    const { creator, old, product, subscriber } = await vault()
    expect((await ofVault(product.id))?.recipes).toEqual(['Old soup'])

    const draft = await makeRecipe(creator.id, { title: 'Draft stew', isPublished: false })
    const added = await makeRecipe(creator.id, { title: 'New curry' })
    await db.insert(productRecipes).values([
      { productId: product.id, recipeId: draft.id, position: 1 },
      { productId: product.id, recipeId: added.id, position: 2 },
    ])
    // The subscriber was last seen on the German site and picked no language: German it is.
    await db.update(user).set({ seenLocale: 'de' }).where(eq(user.id, subscriber.id))
    const digest = await ofVault(product.id)
    expect(digest).toMatchObject({
      recipes: ['New curry'],
      subscribers: [{ email: subscriber.email, locale: 'de' }],
      creatorName: 'Test Cook',
    })
    expect(await ofVault(product.id)).toBeUndefined()

    // Published later: announced in the next digest. `old` stays announced.
    await db.execute(sql`update recipes set is_published = true where id = ${draft.id}`)
    expect((await ofVault(product.id))?.recipes).toEqual(['Draft stew'])
    const marks = await db
      .select({ recipeId: productRecipes.recipeId, announcedAt: productRecipes.announcedAt })
      .from(productRecipes)
      .where(inArray(productRecipes.recipeId, [old.id, draft.id, added.id]))
    expect(marks.every((m) => m.announcedAt !== null)).toBe(true)
  })

  it('keeps the announced marks when the creator saves the vault', async () => {
    const { creator, old, product } = await vault()
    await claimNewRecipes()
    const added = await makeRecipe(creator.id, { title: 'Fresh salad' })
    const result = await saveProduct(creator, product.id, {
      type: 'subscription',
      slug: product.slug,
      title: product.title,
      description: '',
      coverPath: null,
      priceCents: 699,
      interval: 'month',
      recipes: [
        { recipeId: added.id, isPreview: false },
        { recipeId: old.id, isPreview: true },
      ],
    })
    expect(result).toMatchObject({ ok: true })
    expect((await ofVault(product.id))?.recipes).toEqual(['Fresh salad'])
  })

  it('skips cookbooks, drafts and suspended creators', async () => {
    const creator = await makeCreator({ status: 'suspended' })
    const recipe = await makeRecipe(creator.id)
    const suspendedVault = await makeProduct(creator.id, [{ recipeId: recipe.id }], {
      type: 'subscription',
      interval: 'month',
    })
    const other = await makeCreator()
    const r2 = await makeRecipe(other.id)
    const cookbook = await makeProduct(other.id, [{ recipeId: r2.id }])
    const draftVault = await makeProduct(other.id, [{ recipeId: r2.id }], {
      type: 'subscription',
      interval: 'month',
      status: 'draft',
    })
    const ids = (await claimNewRecipes()).map((v) => v.id)
    expect(ids).not.toContain(suspendedVault.id)
    expect(ids).not.toContain(cookbook.id)
    expect(ids).not.toContain(draftVault.id)
  })
})

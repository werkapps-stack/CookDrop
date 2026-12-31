import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, inArray, isNotNull, like, or } from 'drizzle-orm'
import { creators, entitlements, products, recipes, uploads, user, verification } from '@/db/schema'
import { DELETE_LINK_TTL_SECONDS } from '@/lib/config'
import { db } from '@/lib/db'
import { closeRecipientAccount } from '@/lib/stripe/connect'
import { cancelSubscription } from '@/lib/stripe/subscriptions'
import { purgeDeletedCreatorsFiles } from './uploads'
import type { Viewer } from './viewer'

/**
 * Account deletion (DECISIONS D21). The signed-in user asks for it, confirms through a single-use
 * link sent to their email, then everything goes: user, sessions, creator profile, recipes,
 * products, photos, and the Stripe payout account. Subscriptions that would keep charging are
 * canceled: the user's own, and, for a creator, those of their subscribers (D24).
 */

const PREFIX = 'delete-account:'
const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** A fresh confirmation token. Earlier ones for this user stop working. Only the hash is stored. */
export async function createDeletionToken(viewer: Viewer): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.transaction(async (tx) => {
    await tx
      .delete(verification)
      .where(and(like(verification.identifier, `${PREFIX}%`), eq(verification.value, viewer.id)))
    await tx.insert(verification).values({
      identifier: PREFIX + hash(token),
      value: viewer.id,
      expiresAt: new Date(Date.now() + DELETE_LINK_TTL_SECONDS * 1000),
    })
  })
  return token
}

/** The user a valid, unexpired token belongs to, or null. Doesn't use the token up. */
export async function deletionTokenUser(token: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: verification.value })
    .from(verification)
    .where(and(eq(verification.identifier, PREFIX + hash(token)), gt(verification.expiresAt, new Date())))
  return row?.userId ?? null
}

export type DeletedAccount = { email: string; creator: { id: string; handle: string } | null }
export type DeleteAccountResult =
  { ok: true; account: DeletedAccount | null } | { ok: false; error: 'payoutsOpen' | 'subscriptionsOpen' }

/** Subscriptions still charging that end with this account: as buyer, or on the creator's vaults. */
export async function subscriptionsEndingWith(userId: string, creatorId: string | null): Promise<string[]> {
  const ownVaults = creatorId
    ? inArray(
        entitlements.productId,
        db.select({ id: products.id }).from(products).where(eq(products.creatorId, creatorId)),
      )
    : undefined
  const rows = await db
    .selectDistinct({ id: entitlements.stripeSubscriptionId })
    .from(entitlements)
    .where(
      and(
        isNotNull(entitlements.stripeSubscriptionId),
        inArray(entitlements.status, ['active', 'past_due']),
        or(eq(entitlements.buyerId, userId), ownVaults),
      ),
    )
  return rows.flatMap((row) => (row.id ? [row.id] : []))
}

/**
 * Deletes the user and everything they own. Subscriptions are canceled and the Stripe payout
 * account closed first: if Stripe refuses (e.g. a payout is still on its way), nothing is deleted.
 * Returns `account: null` when the user was already gone (a second tap).
 */
export async function deleteAccount(userId: string): Promise<DeleteAccountResult> {
  const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId))
  if (!owner) return { ok: true, account: null }
  const [creator] = await db
    .select({
      id: creators.id,
      handle: creators.handle,
      stripeAccountId: creators.stripeAccountId,
      avatarPath: creators.avatarPath,
      coverPath: creators.coverPath,
    })
    .from(creators)
    .where(eq(creators.userId, userId))

  try {
    for (const id of await subscriptionsEndingWith(userId, creator?.id ?? null)) await cancelSubscription(id)
  } catch (error) {
    console.warn('[account] subscription cancel failed', (error as { code?: string }).code ?? 'unknown')
    return { ok: false, error: 'subscriptionsOpen' }
  }
  if (creator?.stripeAccountId) {
    try {
      await closeRecipientAccount(creator.stripeAccountId)
    } catch (error) {
      console.warn('[account] Stripe close failed', (error as { code?: string }).code ?? 'unknown')
      return { ok: false, error: 'payoutsOpen' }
    }
  }

  await db.transaction(async (tx) => {
    if (creator) {
      // Record every file the creator uses (some predate upload tracking), so the purge below
      // finds them all and retries any that fail.
      const photos = await tx
        .select({ path: recipes.photoPath })
        .from(recipes)
        .where(and(eq(recipes.creatorId, creator.id), isNotNull(recipes.photoPath)))
      const covers = await tx
        .select({ path: products.coverPath })
        .from(products)
        .where(and(eq(products.creatorId, creator.id), isNotNull(products.coverPath)))
      const paths = [creator.avatarPath, creator.coverPath, ...photos.map((r) => r.path), ...covers.map((r) => r.path)]
      const files = paths.filter((p): p is string => Boolean(p)).map((path) => ({ path, creatorId: creator.id }))
      if (files.length > 0) await tx.insert(uploads).values(files).onConflictDoNothing()
    }
    // Cascades to sessions, auth accounts, the creator profile, recipes and products.
    await tx.delete(user).where(eq(user.id, userId))
    await tx
      .delete(verification)
      .where(and(like(verification.identifier, `${PREFIX}%`), eq(verification.value, userId)))
  })

  // The account is gone either way; files that fail stay recorded and the next run retries them.
  await purgeDeletedCreatorsFiles().catch((error) =>
    console.warn('[account] file purge failed', error instanceof Error ? error.name : 'unknown'),
  )
  return {
    ok: true,
    account: { email: owner.email, creator: creator ? { id: creator.id, handle: creator.handle } : null },
  }
}

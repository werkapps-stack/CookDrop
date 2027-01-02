import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { and, asc, desc, eq, gt, inArray, isNotNull, like, or } from 'drizzle-orm'
import {
  creators,
  entitlements,
  favorites,
  orders,
  products,
  recipeOpens,
  recipes,
  reviews,
  shoppingListItems,
  uploads,
  user,
  verification,
} from '@/db/schema'
import { DELETE_LINK_TTL_SECONDS } from '@/lib/config'
import { db } from '@/lib/db'
import { closeRecipientAccount } from '@/lib/stripe/connect'
import { cancelSubscription } from '@/lib/stripe/subscriptions'
import { sweepPdfExports } from './pdf'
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

export type DeletedAccount = {
  email: string
  creator: { id: string; handle: string } | null
  /** Products whose public reviews lose this user's review (their cache is cleared). */
  reviewedProductIds: string[]
}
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

  const reviewed = await db.select({ productId: reviews.productId }).from(reviews).where(eq(reviews.buyerId, userId))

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
  // Cookbook PDFs carry the buyer's email (D32): the user's own, and buyers' of a deleted creator.
  const purges = [purgeDeletedCreatorsFiles(), sweepPdfExports()]
  for (const result of await Promise.allSettled(purges)) {
    if (result.status === 'rejected') {
      console.warn('[account] file purge failed', result.reason instanceof Error ? result.reason.name : 'unknown')
    }
  }
  return {
    ok: true,
    account: {
      email: owner.email,
      creator: creator ? { id: creator.id, handle: creator.handle } : null,
      reviewedProductIds: reviewed.map((r) => r.productId),
    },
  }
}

/**
 * Everything stored about a user, for "Download my data" (GDPR Art. 15 and 20; DECISIONS D27).
 * A creator's sales list only their own side: no buyer email or country.
 */
export async function exportUserData(userId: string) {
  const [account] = await db
    .select({ email: user.email, name: user.name, locale: user.locale, createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, userId))
  if (!account) return null
  const [creator] = await db
    .select({
      id: creators.id,
      handle: creators.handle,
      displayName: creators.displayName,
      bio: creators.bio,
      socials: creators.socials,
      brandColor: creators.brandColor,
      country: creators.country,
      feeBps: creators.feeBps,
      payoutStatus: creators.payoutStatus,
      notifyOnSale: creators.notifyOnSale,
      createdAt: creators.createdAt,
    })
    .from(creators)
    .where(eq(creators.userId, userId))

  const orderFields = {
    id: orders.id,
    product: products.title,
    status: orders.status,
    currency: orders.currency,
    amountTotal: orders.amountTotal,
    amountTax: orders.amountTax,
    amountRefunded: orders.amountRefunded,
    createdAt: orders.createdAt,
    paidAt: orders.paidAt,
  }
  const [purchases, access, favourites, opens, shoppingList, ownReviews, ownRecipes, ownProducts, sales] =
    await Promise.all([
      db
        .select({ ...orderFields, country: orders.buyerCountry, withdrawalWaiverAt: orders.withdrawalWaiverAt })
        .from(orders)
        .leftJoin(products, eq(products.id, orders.productId))
        .where(eq(orders.buyerId, userId))
        .orderBy(asc(orders.createdAt)),
      db
        .select({
          product: products.title,
          status: entitlements.status,
          currentPeriodEnd: entitlements.currentPeriodEnd,
          createdAt: entitlements.createdAt,
        })
        .from(entitlements)
        .innerJoin(products, eq(products.id, entitlements.productId))
        .where(eq(entitlements.buyerId, userId)),
      db
        .select({ recipe: recipes.title, createdAt: favorites.createdAt })
        .from(favorites)
        .innerJoin(recipes, eq(recipes.id, favorites.recipeId))
        .where(eq(favorites.buyerId, userId)),
      db
        .select({
          recipe: recipes.title,
          firstOpenedAt: recipeOpens.firstOpenedAt,
          lastOpenedAt: recipeOpens.lastOpenedAt,
        })
        .from(recipeOpens)
        .innerJoin(recipes, eq(recipes.id, recipeOpens.recipeId))
        .where(eq(recipeOpens.buyerId, userId)),
      db
        .select({
          item: shoppingListItems.item,
          amount: shoppingListItems.amount,
          unit: shoppingListItems.unit,
          checked: shoppingListItems.checked,
          createdAt: shoppingListItems.createdAt,
        })
        .from(shoppingListItems)
        .where(eq(shoppingListItems.buyerId, userId)),
      db
        .select({
          product: products.title,
          rating: reviews.rating,
          body: reviews.body,
          isHidden: reviews.isHidden,
          creatorReply: reviews.creatorReply,
          createdAt: reviews.createdAt,
          updatedAt: reviews.updatedAt,
        })
        .from(reviews)
        .innerJoin(products, eq(products.id, reviews.productId))
        .where(eq(reviews.buyerId, userId)),
      creator ? db.select().from(recipes).where(eq(recipes.creatorId, creator.id)) : [],
      creator ? db.select().from(products).where(eq(products.creatorId, creator.id)) : [],
      creator
        ? db
            .select({
              ...orderFields,
              platformFee: orders.platformFeeAmount,
              stripeFee: orders.stripeFeeAmount,
              creatorAmount: orders.creatorAmount,
              creatorAmountReversed: orders.creatorAmountReversed,
            })
            .from(orders)
            .leftJoin(products, eq(products.id, orders.productId))
            .where(eq(orders.creatorId, creator.id))
            .orderBy(desc(orders.createdAt))
        : [],
    ])
  return {
    account,
    purchases,
    access,
    favourites,
    recipeOpens: opens,
    shoppingList,
    reviews: ownReviews,
    ...(creator ? { creator, recipes: ownRecipes, products: ownProducts, sales } : {}),
  }
}

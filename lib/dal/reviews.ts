import 'server-only'
import { and, avg, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { productRecipes, products, recipeOpens, recipes, reviews } from '@/db/schema'
import { db } from '@/lib/db'
import { hasEntitlement } from './library'
import type { Owner } from './owner'

/** Reviews (DECISIONS D29): buyers rate what they cooked from, creators reply once. */

const OPENS_NEEDED = 3

/**
 * Where a buyer stands: recipes of this product they opened, how many a review needs (3, or all
 * of them when the product has fewer), and their review if they wrote one.
 */
export async function getReviewState(userId: string, productId: string) {
  const [[counts], [review]] = await Promise.all([
    db
      .select({
        recipes: count(recipes.id),
        opened: count(recipeOpens.recipeId),
      })
      .from(productRecipes)
      .innerJoin(recipes, and(eq(recipes.id, productRecipes.recipeId), eq(recipes.isPublished, true)))
      .leftJoin(recipeOpens, and(eq(recipeOpens.recipeId, recipes.id), eq(recipeOpens.buyerId, userId)))
      .where(eq(productRecipes.productId, productId)),
    db
      .select({ rating: reviews.rating, body: reviews.body })
      .from(reviews)
      .where(and(eq(reviews.buyerId, userId), eq(reviews.productId, productId))),
  ])
  const needed = Math.min(OPENS_NEEDED, counts?.recipes ?? 0)
  const opened = counts?.opened ?? 0
  return { opened, needed, canReview: needed > 0 && opened >= needed, review: review ?? null }
}

export type SaveReviewResult = { ok: true } | { ok: false; error: 'notFound' | 'reviewNotYet' }

/** Writes or updates the buyer's one review. The creator's reply and a hidden flag stay. */
export async function saveReview(
  userId: string,
  input: { productId: string; rating: number; body: string | null },
): Promise<SaveReviewResult> {
  if (!(await hasEntitlement(userId, input.productId))) return { ok: false, error: 'notFound' }
  if (!(await getReviewState(userId, input.productId)).canReview) return { ok: false, error: 'reviewNotYet' }
  await db
    .insert(reviews)
    .values({ buyerId: userId, productId: input.productId, rating: input.rating, body: input.body })
    .onConflictDoUpdate({
      target: [reviews.buyerId, reviews.productId],
      set: { rating: input.rating, body: input.body, updatedAt: new Date() },
    })
  return { ok: true }
}

const visible = (productId: string) => and(eq(reviews.productId, productId), eq(reviews.isHidden, false))

/** The product page: average and count of visible reviews, and the 10 latest. No buyer details. */
export async function listPublicReviews(productId: string) {
  const [[summary], latest] = await Promise.all([
    db
      .select({ count: count(), average: avg(reviews.rating).mapWith(Number) })
      .from(reviews)
      .where(visible(productId)),
    db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        body: reviews.body,
        creatorReply: reviews.creatorReply,
        createdAt: reviews.createdAt,
      })
      .from(reviews)
      .where(visible(productId))
      .orderBy(desc(reviews.createdAt))
      .limit(10),
  ])
  return { count: summary?.count ?? 0, average: summary?.average ?? 0, latest }
}

/** The creator's reviews, unanswered first, then newest. */
export async function listOwnReviews(owner: Owner) {
  return db
    .select({
      id: reviews.id,
      productTitle: products.title,
      rating: reviews.rating,
      body: reviews.body,
      isHidden: reviews.isHidden,
      creatorReply: reviews.creatorReply,
      createdAt: reviews.createdAt,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .where(eq(products.creatorId, owner.id))
    .orderBy(sql`${reviews.creatorReply} is not null`, desc(reviews.createdAt))
    .limit(100)
}

/** Saves the creator's reply if there is none yet. Returns the product (for its cache tag), or null. */
export async function replyToReview(owner: Owner, reviewId: string, reply: string): Promise<string | null> {
  const [row] = await db
    .update(reviews)
    .set({ creatorReply: reply, repliedAt: new Date() })
    .where(
      and(
        eq(reviews.id, reviewId),
        isNull(reviews.creatorReply),
        inArray(
          reviews.productId,
          db.select({ id: products.id }).from(products).where(eq(products.creatorId, owner.id)),
        ),
      ),
    )
    .returning({ productId: reviews.productId })
  return row?.productId ?? null
}

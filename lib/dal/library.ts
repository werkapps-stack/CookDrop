import 'server-only'
import { and, count, desc, eq, exists, gt, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { creators, entitlements, favorites, productRecipes, products, recipeOpens, recipes } from '@/db/schema'
import { db } from '@/lib/db'
import { singular } from '@/lib/recipes/shopping'
import type { SearchFilters } from '@/lib/schemas/search'

/**
 * What a buyer can open (spec: `has_recipe_access`). Access = an open entitlement on any product
 * that contains the recipe, or owning the recipe. Archived products stay readable for buyers.
 * Open: active, or past due while Stripe retries the card, and inside the paid period
 * (subscriptions; one-off cookbooks have no period end).
 */
export const isOpen = and(
  inArray(entitlements.status, ['active', 'past_due']),
  or(isNull(entitlements.currentPeriodEnd), gt(entitlements.currentPeriodEnd, sql`now()`)),
)

const ownedBy = (userId: string) => and(eq(entitlements.buyerId, userId), isOpen)

/** True when the user can open this product now. */
export async function hasEntitlement(userId: string, productId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(and(ownedBy(userId), eq(entitlements.productId, productId)))
  return !!row
}

/** The buyer's vault subscriptions, for the account page (managed in the Customer Portal). */
export async function listSubscriptions(userId: string) {
  return db
    .select({
      subscriptionId: sql<string>`${entitlements.stripeSubscriptionId}`,
      title: products.title,
      status: entitlements.status,
      periodEnd: entitlements.currentPeriodEnd,
    })
    .from(entitlements)
    .innerJoin(products, eq(products.id, entitlements.productId))
    .where(and(eq(entitlements.buyerId, userId), isNotNull(entitlements.stripeSubscriptionId)))
    .orderBy(desc(entitlements.createdAt))
}

export async function ownsSubscription(userId: string, subscriptionId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(and(eq(entitlements.buyerId, userId), eq(entitlements.stripeSubscriptionId, subscriptionId)))
  return !!row
}

const cardFields = {
  id: recipes.id,
  title: recipes.title,
  photoPath: recipes.photoPath,
  prepMinutes: recipes.prepMinutes,
  cookMinutes: recipes.cookMinutes,
}

/** The buyer's cookbooks, newest purchase first. */
export async function listLibrary(userId: string) {
  return db
    .select({
      id: products.id,
      title: products.title,
      coverPath: products.coverPath,
      creatorName: creators.displayName,
      recipeCount: count(recipes.id),
    })
    .from(entitlements)
    .innerJoin(products, eq(products.id, entitlements.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .leftJoin(productRecipes, eq(productRecipes.productId, products.id))
    .leftJoin(recipes, and(eq(recipes.id, productRecipes.recipeId), eq(recipes.isPublished, true)))
    .where(ownedBy(userId))
    .groupBy(products.id, creators.id, entitlements.createdAt)
    .orderBy(desc(entitlements.createdAt))
}

/** One owned cookbook's header (its recipes come from `searchRecipes`), or null if the buyer can't open it. */
export async function getLibraryProduct(userId: string, productId: string) {
  const [product] = await db
    .select({
      id: products.id,
      title: products.title,
      coverPath: products.coverPath,
      creatorName: creators.displayName,
      brandColor: creators.brandColor,
    })
    .from(entitlements)
    .innerJoin(products, eq(products.id, entitlements.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(and(ownedBy(userId), eq(products.id, productId)))
  return product ?? null
}

/** The recipe is published and in a product this user can open (`productId` narrows it to one). */
const bought = (userId: string, productId?: string) =>
  and(
    eq(recipes.isPublished, true),
    exists(
      db
        .select({ one: sql`1` })
        .from(productRecipes)
        .innerJoin(entitlements, eq(entitlements.productId, productRecipes.productId))
        .where(
          and(
            eq(productRecipes.recipeId, recipes.id),
            ownedBy(userId),
            productId ? eq(productRecipes.productId, productId) : undefined,
          ),
        ),
    ),
  )

/** Bought, or written by this user (creators can open their own drafts). */
const canOpen = (userId: string) =>
  or(
    bought(userId),
    exists(
      db
        .select({ one: sql`1` })
        .from(creators)
        .where(and(eq(creators.id, recipes.creatorId), eq(creators.userId, userId))),
    ),
  )

/** The full recipe if this user may open it: they bought a cookbook with it, or they wrote it. */
export async function getRecipeForUser(userId: string, recipeId: string) {
  const [row] = await db
    .select({
      id: recipes.id,
      title: recipes.title,
      description: recipes.description,
      photoPath: recipes.photoPath,
      servings: recipes.servings,
      prepMinutes: recipes.prepMinutes,
      cookMinutes: recipes.cookMinutes,
      ingredients: recipes.ingredients,
      steps: recipes.steps,
      nutrition: recipes.nutrition,
      diets: recipes.diets,
      reelUrl: recipes.reelUrl,
      brandColor: creators.brandColor,
      isOwner: sql<boolean>`${creators.userId} = ${userId}`,
      isFavorite: sql<boolean>`exists (select 1 from ${favorites} where ${favorites.buyerId} = ${userId} and ${favorites.recipeId} = ${recipes.id})`,
    })
    .from(recipes)
    .innerJoin(creators, eq(creators.id, recipes.creatorId))
    .where(and(eq(recipes.id, recipeId), canOpen(userId)))
  return row ?? null
}

/** True when the user may open the recipe (checked before favouriting or adding it to the list). */
export async function canOpenRecipe(userId: string, recipeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(eq(recipes.id, recipeId), canOpen(userId)))
  return !!row
}

const totalMinutes = sql<number>`coalesce(${recipes.prepMinutes}, 0) + coalesce(${recipes.cookMinutes}, 0)`

/**
 * "tomatoes pas" → "tomato:* & pas:*": every word must match the start of a word in the title,
 * an ingredient or a tag. Only letters and digits reach `to_tsquery`, so its syntax can't be injected.
 */
export function toPrefixQuery(q: string): string | null {
  const terms = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8).map(singular)
  return terms.length ? terms.map((t) => `${t}:*`).join(' & ') : null
}

/**
 * Bought recipes matching the search (spec: Postgres full-text search, limited to what the buyer
 * can open), plus the diets and tags present in the whole scope for the filter chips. One query:
 * the scope is one buyer's recipes, so the text vector is built on the fly (DECISIONS D25).
 */
export async function searchRecipes(userId: string, filters: SearchFilters, productId?: string) {
  const query = filters.q ? toPrefixQuery(filters.q) : null
  const conditions: SQL[] = []
  if (query)
    conditions.push(
      sql`to_tsvector('simple', ${recipes.title} || ' ' || jsonb_path_query_array(${recipes.ingredients}, '$[*].item')::text || ' ' || array_to_string(${recipes.tags}, ' ')) @@ to_tsquery('simple', ${query})`,
    )
  if (filters.time) conditions.push(sql`${totalMinutes} between 1 and ${filters.time}`)
  if (filters.diet) conditions.push(sql`${filters.diet} = any(${recipes.diets})`)
  if (filters.tag) conditions.push(sql`${filters.tag} = any(${recipes.tags})`)
  const match = conditions.length ? sql<boolean>`(${sql.join(conditions, sql` and `)})` : sql<boolean>`true`

  const rows = await db
    .select({ ...cardFields, diets: recipes.diets, tags: recipes.tags, match })
    .from(recipes)
    .where(bought(userId, productId))
    .orderBy(
      ...(filters.sort === 'quickest' ? [sql`nullif(${totalMinutes}, 0) asc nulls last`] : []),
      desc(recipes.createdAt),
    )
  return {
    results: rows
      .filter((r) => r.match)
      .map(({ id, title, photoPath, prepMinutes, cookMinutes }) => ({
        id,
        title,
        photoPath,
        prepMinutes,
        cookMinutes,
      })),
    diets: [...new Set(rows.flatMap((r) => r.diets))].sort(),
    tags: [...new Set(rows.flatMap((r) => r.tags))].sort(),
    total: rows.length,
  }
}

/** Hearted recipes the buyer can still open, newest heart first. */
export async function listFavorites(userId: string, limit = 24) {
  return db
    .select(cardFields)
    .from(favorites)
    .innerJoin(recipes, eq(recipes.id, favorites.recipeId))
    .where(and(eq(favorites.buyerId, userId), bought(userId)))
    .orderBy(desc(favorites.createdAt))
    .limit(limit)
}

export async function setFavorite(userId: string, recipeId: string, on: boolean) {
  if (on) await db.insert(favorites).values({ buyerId: userId, recipeId }).onConflictDoNothing()
  else await db.delete(favorites).where(and(eq(favorites.buyerId, userId), eq(favorites.recipeId, recipeId)))
}

/** "Recently cooked": bought recipes by last open. */
export async function listRecentlyOpened(userId: string, limit = 6) {
  return db
    .select(cardFields)
    .from(recipeOpens)
    .innerJoin(recipes, eq(recipes.id, recipeOpens.recipeId))
    .where(and(eq(recipeOpens.buyerId, userId), bought(userId)))
    .orderBy(desc(recipeOpens.lastOpenedAt))
    .limit(limit)
}

/** Notes that a buyer opened a recipe (first and last time). Callers skip the recipe's own creator. */
export async function recordOpen(userId: string, recipeId: string) {
  await db
    .insert(recipeOpens)
    .values({ buyerId: userId, recipeId })
    .onConflictDoUpdate({
      target: [recipeOpens.buyerId, recipeOpens.recipeId],
      set: { lastOpenedAt: sql`now()` },
    })
}

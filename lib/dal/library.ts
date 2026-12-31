import 'server-only'
import { and, asc, count, desc, eq, exists, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { creators, entitlements, productRecipes, products, recipes } from '@/db/schema'
import { db } from '@/lib/db'

/**
 * What a buyer can open (spec: `has_recipe_access`). Access = an open entitlement on any product
 * that contains the recipe, or owning the recipe. Archived products stay readable for buyers.
 * Open: active, or past due while Stripe retries the card, and inside the paid period
 * (subscriptions; one-off cookbooks have no period end).
 */
const isOpen = and(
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

/** One owned cookbook with its recipe cards, or null if the buyer can't open it. */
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
  if (!product) return null
  const cards = await db
    .select(cardFields)
    .from(productRecipes)
    .innerJoin(recipes, eq(recipes.id, productRecipes.recipeId))
    .where(and(eq(productRecipes.productId, productId), eq(recipes.isPublished, true)))
    .orderBy(asc(productRecipes.position))
  return { product, recipes: cards }
}

/** The full recipe if this user may open it: they bought a cookbook with it, or they wrote it. */
export async function getRecipeForUser(userId: string, recipeId: string) {
  const bought = exists(
    db
      .select({ one: entitlements.id })
      .from(productRecipes)
      .innerJoin(entitlements, eq(entitlements.productId, productRecipes.productId))
      .where(and(eq(productRecipes.recipeId, recipes.id), ownedBy(userId))),
  )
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
    })
    .from(recipes)
    .innerJoin(creators, eq(creators.id, recipes.creatorId))
    .where(and(eq(recipes.id, recipeId), or(eq(creators.userId, userId), and(eq(recipes.isPublished, true), bought))))
  return row ?? null
}

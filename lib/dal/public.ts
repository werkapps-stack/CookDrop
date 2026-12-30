import 'server-only'
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { creators, productRecipes, products, recipes } from '@/db/schema'
import { db } from '@/lib/db'

/**
 * Everything anonymous visitors can read. Locked recipes only ever expose card fields
 * (title, photo, times, diets) and, on the teaser page, how many ingredients and steps there are.
 * Ingredients and steps are selected in getPreviewRecipe only, which requires the recipe to be a
 * preview of a published product.
 */

const liveProduct = and(eq(products.status, 'published'), eq(creators.status, 'active'))

const creatorFields = {
  id: creators.id,
  handle: creators.handle,
  displayName: creators.displayName,
  bio: creators.bio,
  avatarPath: creators.avatarPath,
  coverPath: creators.coverPath,
  socials: creators.socials,
  brandColor: creators.brandColor,
}

const cardFields = {
  id: recipes.id,
  slug: recipes.slug,
  title: recipes.title,
  photoPath: recipes.photoPath,
  prepMinutes: recipes.prepMinutes,
  cookMinutes: recipes.cookMinutes,
  diets: recipes.diets,
}

async function getPublicCreator(handle: string) {
  const [creator] = await db
    .select(creatorFields)
    .from(creators)
    .where(and(eq(creators.handle, handle), eq(creators.status, 'active')))
  return creator ?? null
}

export async function getStorefront(handle: string) {
  const creator = await getPublicCreator(handle)
  if (!creator) return null

  const list = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      description: products.description,
      type: products.type,
      interval: products.interval,
      priceCents: products.priceCents,
      currency: products.currency,
      coverPath: products.coverPath,
      recipeCount: count(recipes.id),
    })
    .from(products)
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .leftJoin(productRecipes, eq(productRecipes.productId, products.id))
    .leftJoin(recipes, and(eq(recipes.id, productRecipes.recipeId), eq(recipes.isPublished, true)))
    .where(and(eq(products.creatorId, creator.id), liveProduct))
    .groupBy(products.id)
    .orderBy(asc(products.createdAt))

  const previews =
    list.length === 0
      ? []
      : await db
          .selectDistinctOn([recipes.id], { ...cardFields, productSlug: products.slug })
          .from(productRecipes)
          .innerJoin(recipes, eq(recipes.id, productRecipes.recipeId))
          .innerJoin(products, eq(products.id, productRecipes.productId))
          .where(
            and(
              inArray(
                products.id,
                list.map((p) => p.id),
              ),
              eq(productRecipes.isPreview, true),
              eq(recipes.isPublished, true),
            ),
          )
          .limit(6)

  return { creator, products: list, freeRecipes: previews }
}

export async function getProductPage(handle: string, slug: string) {
  const creator = await getPublicCreator(handle)
  if (!creator) return null
  const [product] = await db
    .select({
      id: products.id,
      slug: products.slug,
      title: products.title,
      description: products.description,
      type: products.type,
      interval: products.interval,
      priceCents: products.priceCents,
      currency: products.currency,
      coverPath: products.coverPath,
    })
    .from(products)
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(and(eq(products.creatorId, creator.id), eq(products.slug, slug), liveProduct))
  if (!product) return null

  const cards = await db
    .select({ ...cardFields, isPreview: productRecipes.isPreview })
    .from(productRecipes)
    .innerJoin(recipes, eq(recipes.id, productRecipes.recipeId))
    .where(and(eq(productRecipes.productId, product.id), eq(recipes.isPublished, true)))
    .orderBy(asc(productRecipes.position))

  return { creator, product, recipes: cards }
}

/** Full recipe, only when it is a published preview of a published product of an active creator. */
export async function getPreviewRecipe(handle: string, productSlug: string, recipeSlug: string) {
  const [row] = await db
    .select({
      creatorId: creators.id,
      brandColor: creators.brandColor,
      productTitle: products.title,
      recipe: {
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
        tags: recipes.tags,
        diets: recipes.diets,
        reelUrl: recipes.reelUrl,
      },
    })
    .from(recipes)
    .innerJoin(productRecipes, eq(productRecipes.recipeId, recipes.id))
    .innerJoin(products, eq(products.id, productRecipes.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(
      and(
        eq(creators.handle, handle),
        eq(products.slug, productSlug),
        eq(recipes.slug, recipeSlug),
        eq(recipes.isPublished, true),
        eq(productRecipes.isPreview, true),
        liveProduct,
      ),
    )
  return row ?? null
}

/**
 * Teaser for a locked recipe, the page a creator links from a reel (DECISIONS D22). Only card
 * fields, the description and counts: the ingredients and steps columns are never selected.
 */
export async function getRecipeTeaser(handle: string, productSlug: string, recipeSlug: string) {
  const [row] = await db
    .select({
      creatorId: creators.id,
      brandColor: creators.brandColor,
      product: {
        slug: products.slug,
        title: products.title,
        type: products.type,
        interval: products.interval,
        priceCents: products.priceCents,
        currency: products.currency,
      },
      recipe: {
        ...cardFields,
        description: recipes.description,
        servings: recipes.servings,
        ingredientCount: sql<number>`jsonb_array_length(${recipes.ingredients})`.mapWith(Number),
        stepCount: sql<number>`jsonb_array_length(${recipes.steps})`.mapWith(Number),
      },
    })
    .from(recipes)
    .innerJoin(productRecipes, eq(productRecipes.recipeId, recipes.id))
    .innerJoin(products, eq(products.id, productRecipes.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(
      and(
        eq(creators.handle, handle),
        eq(products.slug, productSlug),
        eq(recipes.slug, recipeSlug),
        eq(recipes.isPublished, true),
        liveProduct,
      ),
    )
  return row ?? null
}

import 'server-only'
import { and, asc, desc, eq, ilike, sql } from 'drizzle-orm'
import { productRecipes, products, recipes } from '@/db/schema'
import { db } from '@/lib/db'
import { publishProblems, recipeSchema, type RecipeInput } from '@/lib/schemas/recipe'
import { ownsPath, uniqueSlug, type Owner } from './owner'
import { discardImages } from './uploads'

const byOwner = (owner: Owner, id: string) => and(eq(recipes.id, id), eq(recipes.creatorId, owner.id))

export async function listOwnRecipes(owner: Owner, filter: { q?: string; status?: 'published' | 'draft' } = {}) {
  return db
    .select({
      id: recipes.id,
      title: recipes.title,
      photoPath: recipes.photoPath,
      isPublished: recipes.isPublished,
      updatedAt: recipes.updatedAt,
      // On the storefront when it's in a published cookbook or subscription: the oldest one gives its link.
      liveProductSlug: sql<string | null>`(${db
        .select({ slug: products.slug })
        .from(productRecipes)
        .innerJoin(products, eq(products.id, productRecipes.productId))
        .where(and(eq(productRecipes.recipeId, recipes.id), eq(products.status, 'published')))
        .orderBy(asc(products.createdAt))
        .limit(1)})`,
      slug: recipes.slug,
    })
    .from(recipes)
    .where(
      and(
        eq(recipes.creatorId, owner.id),
        filter.q ? ilike(recipes.title, `%${filter.q.replace(/[%_\\]/g, '\\$&')}%`) : undefined,
        filter.status ? eq(recipes.isPublished, filter.status === 'published') : undefined,
      ),
    )
    .orderBy(desc(recipes.updatedAt))
}

export async function getOwnRecipe(owner: Owner, id: string) {
  const [row] = await db.select().from(recipes).where(byOwner(owner, id))
  return row ?? null
}

export async function createRecipe(owner: Owner): Promise<string> {
  return db.transaction(async (tx) => {
    const slug = await uniqueSlug(tx, recipes, owner, 'untitled')
    const [row] = await tx
      .insert(recipes)
      .values({ creatorId: owner.id, title: '', slug })
      .returning({ id: recipes.id })
    return row!.id
  })
}

export type SaveRecipeResult =
  { ok: true } | { ok: false; error: 'notFound' | 'invalid' } | { ok: false; error: 'notReady'; problems: string[] }

/**
 * Saves the editor state. The slug follows the title while the recipe is unpublished
 * (no public link exists yet) and stays fixed while it is published.
 */
export async function saveRecipe(owner: Owner, id: string, input: RecipeInput): Promise<SaveRecipeResult> {
  const parsed = recipeSchema.safeParse(input)
  if (!parsed.success || !ownsPath(owner, parsed.data.photoPath)) return { ok: false, error: 'invalid' }
  const data = parsed.data
  if (data.isPublished) {
    const problems = publishProblems(data)
    if (problems.length > 0) return { ok: false, error: 'notReady', problems }
  }

  const replacedPhoto = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ isPublished: recipes.isPublished, slug: recipes.slug, photoPath: recipes.photoPath })
      .from(recipes)
      .where(byOwner(owner, id))
      .for('update')
    if (!current) return undefined

    const slug = current.isPublished ? current.slug : await uniqueSlug(tx, recipes, owner, data.title || 'untitled', id)
    await tx
      .update(recipes)
      .set({ ...data, slug, description: data.description || null, reelUrl: data.reelUrl || null })
      .where(byOwner(owner, id))
    return current.photoPath !== data.photoPath ? current.photoPath : null
  })

  if (replacedPhoto === undefined) return { ok: false, error: 'notFound' }
  await discardImages(owner, [replacedPhoto])
  return { ok: true }
}

export async function deleteRecipe(owner: Owner, id: string): Promise<boolean> {
  const [row] = await db.delete(recipes).where(byOwner(owner, id)).returning({ photoPath: recipes.photoPath })
  if (!row) return false
  await discardImages(owner, [row.photoPath])
  return true
}

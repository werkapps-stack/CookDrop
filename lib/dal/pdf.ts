import 'server-only'
import { and, asc, eq, exists, inArray, not, notExists, or, sql, type Column } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { creators, entitlements, pdfExports, productRecipes, products, recipes, user } from '@/db/schema'
import { db } from '@/lib/db'
import { deleteObject } from '@/lib/storage'
import { isOpen } from './library'

/** Cookbook PDFs (DECISIONS D32): what goes in one, who may have it, and the stored files. */

// Own name: the outer query may read `products` too, and an unaliased inner copy would match itself.
const owned = alias(products, 'owned_product')

/** The user (an id, or a column in the outer query) holds open access to the product, or wrote it. */
const mayHave = (userId: string | Column, productId: Column) =>
  or(
    exists(
      db
        .select({ one: sql`1` })
        .from(entitlements)
        .where(and(eq(entitlements.buyerId, userId), eq(entitlements.productId, productId), isOpen)),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(owned)
        .innerJoin(creators, eq(creators.id, owned.creatorId))
        .where(and(eq(owned.id, productId), eq(creators.userId, userId))),
    ),
  )

/** Everything the PDF prints, or null when this user may not download it. */
export async function getPdfSource(userId: string, productId: string) {
  const [product] = await db
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      coverPath: products.coverPath,
      updatedAt: products.updatedAt,
      creatorName: creators.displayName,
      handle: creators.handle,
      socials: creators.socials,
    })
    .from(products)
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(and(eq(products.id, productId), mayHave(userId, products.id)))
  if (!product) return null

  const items = await db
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
      updatedAt: recipes.updatedAt,
    })
    .from(productRecipes)
    .innerJoin(recipes, eq(recipes.id, productRecipes.recipeId))
    .where(and(eq(productRecipes.productId, productId), eq(recipes.isPublished, true)))
    .orderBy(asc(productRecipes.position), asc(recipes.title))
  return { ...product, recipes: items }
}

export type PdfSource = NonNullable<Awaited<ReturnType<typeof getPdfSource>>>

export async function getPdfExport(userId: string, productId: string) {
  const [row] = await db
    .select({ path: pdfExports.path, version: pdfExports.version })
    .from(pdfExports)
    .where(and(eq(pdfExports.userId, userId), eq(pdfExports.productId, productId)))
  return row ?? null
}

/** Records the new file and deletes the one it replaces. Call after the file is stored. */
export async function savePdfExport(userId: string, productId: string, path: string, version: string) {
  const previous = await getPdfExport(userId, productId)
  await db
    .insert(pdfExports)
    .values({ userId, productId, path, version })
    .onConflictDoUpdate({
      target: [pdfExports.userId, pdfExports.productId],
      set: { path, version, createdAt: sql`now()` },
    })
  // A failed delete leaves an untracked file behind; it holds nothing the buyer can't download.
  if (previous && previous.path !== path) await deleteObject(previous.path)
}

/**
 * Deletes PDFs nobody may have any more: the user or product is gone, or access ended
 * (refund, lapsed subscription). A file whose delete fails keeps its row and is retried next time.
 */
export async function sweepPdfExports(): Promise<number> {
  const stale = await db
    .select({ userId: pdfExports.userId, productId: pdfExports.productId, path: pdfExports.path })
    .from(pdfExports)
    .where(
      or(
        notExists(db.select({ id: user.id }).from(user).where(eq(user.id, pdfExports.userId))),
        notExists(db.select({ id: products.id }).from(products).where(eq(products.id, pdfExports.productId))),
        not(mayHave(pdfExports.userId, pdfExports.productId)!),
      ),
    )
  const gone: string[] = []
  for (const row of stale) if (await deleteObject(row.path)) gone.push(row.path)
  if (gone.length > 0) await db.delete(pdfExports).where(inArray(pdfExports.path, gone))
  return gone.length
}

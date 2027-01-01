import 'server-only'
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm'
import { creators, productRecipes, products, recipes } from '@/db/schema'
import { db } from '@/lib/db'
import { productSchema, type ProductInput } from '@/lib/schemas/product'
import { ownsPath, type Owner } from './owner'
import { discardImages } from './uploads'

const byOwner = (owner: Owner, id: string) => and(eq(products.id, id), eq(products.creatorId, owner.id))

export async function listOwnProducts(owner: Owner) {
  return db
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      type: products.type,
      status: products.status,
      priceCents: products.priceCents,
      currency: products.currency,
      interval: products.interval,
      coverPath: products.coverPath,
      recipeCount: count(productRecipes.recipeId),
    })
    .from(products)
    .leftJoin(productRecipes, eq(productRecipes.productId, products.id))
    .where(eq(products.creatorId, owner.id))
    .groupBy(products.id)
    .orderBy(desc(products.updatedAt))
}

export async function getOwnProduct(owner: Owner, id: string) {
  const [product] = await db.select().from(products).where(byOwner(owner, id))
  if (!product) return null
  const items = await db
    .select({ recipeId: productRecipes.recipeId, isPreview: productRecipes.isPreview })
    .from(productRecipes)
    .where(eq(productRecipes.productId, id))
    .orderBy(asc(productRecipes.position))
  return { ...product, recipes: items }
}

export type SaveProductResult = { ok: true; id: string } | { ok: false; error: 'notFound' | 'invalid' | 'slugTaken' }

/** Creates (id = null) or updates a product and its recipe list in one transaction. */
export async function saveProduct(owner: Owner, id: string | null, input: ProductInput): Promise<SaveProductResult> {
  const parsed = productSchema.safeParse(input)
  if (!parsed.success || !ownsPath(owner, parsed.data.coverPath)) return { ok: false, error: 'invalid' }
  const { recipes: items, ...fields } = parsed.data

  let replacedCover: string | null = null
  const result = await db.transaction(async (tx): Promise<SaveProductResult> => {
    // Only this creator's recipes can go into this creator's product.
    if (items.length > 0) {
      const [owned] = await tx
        .select({ n: count() })
        .from(recipes)
        .where(
          and(
            eq(recipes.creatorId, owner.id),
            inArray(
              recipes.id,
              items.map((r) => r.recipeId),
            ),
          ),
        )
      if (owned?.n !== items.length) return { ok: false, error: 'invalid' }
    }

    const [clash] = await tx
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.creatorId, owner.id), eq(products.slug, fields.slug)))
    if (clash && clash.id !== id) return { ok: false, error: 'slugTaken' }

    const values = { ...fields, description: fields.description || null }
    let productId: string
    if (id) {
      const [current] = await tx
        .select({ coverPath: products.coverPath })
        .from(products)
        .where(byOwner(owner, id))
        .for('update')
      if (!current) return { ok: false, error: 'notFound' }
      await tx.update(products).set(values).where(byOwner(owner, id))
      if (current.coverPath !== fields.coverPath) replacedCover = current.coverPath
      productId = id
    } else {
      const [row] = await tx
        .insert(products)
        .values({ ...values, creatorId: owner.id })
        .returning({ id: products.id })
      productId = row!.id
    }

    // Rows are rewritten on every save; recipes that stay keep their "announced" mark (D29).
    const removed = await tx
      .delete(productRecipes)
      .where(eq(productRecipes.productId, productId))
      .returning({ recipeId: productRecipes.recipeId, announcedAt: productRecipes.announcedAt })
    const announced = new Map(removed.map((r) => [r.recipeId, r.announcedAt]))
    if (items.length > 0) {
      await tx.insert(productRecipes).values(
        items.map((r, position) => ({
          productId,
          recipeId: r.recipeId,
          isPreview: r.isPreview,
          position,
          announcedAt: announced.get(r.recipeId) ?? null,
        })),
      )
    }
    return { ok: true, id: productId }
  })

  if (result.ok) await discardImages(owner, [replacedCover])
  return result
}

export type SetStatusResult = { ok: true } | { ok: false; error: 'notFound' | 'productEmpty' | 'payoutsNotReady' }

/** Publishing needs payouts ready (DECISIONS D14) and at least one published recipe in the product. */
export async function setProductStatus(
  owner: Owner,
  id: string,
  status: 'draft' | 'published' | 'archived',
): Promise<SetStatusResult> {
  return db.transaction(async (tx) => {
    const [product] = await tx.select({ id: products.id }).from(products).where(byOwner(owner, id)).for('update')
    if (!product) return { ok: false, error: 'notFound' }
    if (status === 'published') {
      const [creator] = await tx
        .select({ payoutStatus: creators.payoutStatus })
        .from(creators)
        .where(eq(creators.id, owner.id))
      if (creator?.payoutStatus !== 'ready') return { ok: false, error: 'payoutsNotReady' }
      const [ready] = await tx
        .select({ n: count() })
        .from(productRecipes)
        .innerJoin(recipes, eq(recipes.id, productRecipes.recipeId))
        .where(and(eq(productRecipes.productId, id), eq(recipes.isPublished, true)))
      if (!ready || ready.n === 0) return { ok: false, error: 'productEmpty' }
    }
    await tx.update(products).set({ status }).where(byOwner(owner, id))
    return { ok: true }
  })
}

/** Drafts only; anything that was ever on sale gets archived instead (orders reference it from M4). */
export async function deleteDraftProduct(owner: Owner, id: string): Promise<boolean> {
  const [row] = await db
    .delete(products)
    .where(and(byOwner(owner, id), eq(products.status, 'draft')))
    .returning({ coverPath: products.coverPath })
  if (!row) return false
  await discardImages(owner, [row.coverPath])
  return true
}

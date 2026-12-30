import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { entitlements, products, user } from '@/db/schema'
import { getLibraryProduct, getRecipeForUser, listLibrary } from '@/lib/dal/library'
import { hasEntitlement } from '@/lib/dal/orders'
import { db } from '@/lib/db'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

async function buyer() {
  const [u] = await db
    .insert(user)
    .values({ email: `b-${crypto.randomUUID().slice(0, 8)}@test.cookdrop.app` })
    .returning({ id: user.id })
  return u!.id
}

async function setup() {
  const creator = await makeCreator()
  const recipe = await makeRecipe(creator.id)
  const draft = await makeRecipe(creator.id, { isPublished: false })
  const product = await makeProduct(creator.id, [{ recipeId: recipe.id }, { recipeId: draft.id }])
  const owner = await buyer()
  await db.insert(entitlements).values({ buyerId: owner, productId: product.id })
  return { creator, recipe, draft, product, owner }
}

describe('buyer access', () => {
  it('a buyer opens recipes of what they bought, with ingredients and steps', async () => {
    const { owner, recipe, product } = await setup()
    const full = await getRecipeForUser(owner, recipe.id)
    expect(full?.ingredients[0]?.item).toBe('secret flour')
    expect(full?.steps).toHaveLength(1)
    expect(await hasEntitlement(owner, product.id)).toBe(true)
  })

  it('another buyer gets nothing', async () => {
    const { recipe, product } = await setup()
    const other = await buyer()
    expect(await getRecipeForUser(other, recipe.id)).toBeNull()
    expect(await getLibraryProduct(other, product.id)).toBeNull()
    expect(await hasEntitlement(other, product.id)).toBe(false)
  })

  it('unpublished recipes stay hidden from buyers but open for their creator', async () => {
    const { owner, draft, creator } = await setup()
    expect(await getRecipeForUser(owner, draft.id)).toBeNull()
    expect(await getRecipeForUser(creator.viewer.id, draft.id)).not.toBeNull()
  })

  it('revoked access closes everything', async () => {
    const { owner, recipe, product } = await setup()
    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, owner))
    expect(await getRecipeForUser(owner, recipe.id)).toBeNull()
    expect(await getLibraryProduct(owner, product.id)).toBeNull()
    expect(await listLibrary(owner)).toHaveLength(0)
  })

  it('the library lists owned cookbooks with their published recipes, also after archiving', async () => {
    const { owner, product, recipe } = await setup()
    await db.update(products).set({ status: 'archived' }).where(eq(products.id, product.id))
    expect(await listLibrary(owner)).toEqual([expect.objectContaining({ id: product.id, recipeCount: 1 })])
    expect((await getLibraryProduct(owner, product.id))?.recipes.map((r) => r.id)).toEqual([recipe.id])
  })
})

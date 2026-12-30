import { describe, expect, it } from 'vitest'
import { getPreviewRecipe, getProductPage, getRecipeTeaser, getStorefront } from '@/lib/dal/public'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

/** Spec M2: a logged-out user cannot fetch a locked recipe's ingredients or steps. */
describe('public access (anonymous)', () => {
  it('never returns ingredients or steps for locked recipes on the product page', async () => {
    const c = await makeCreator()
    const locked = await makeRecipe(c.id)
    const preview = await makeRecipe(c.id)
    const p = await makeProduct(c.id, [{ recipeId: preview.id, isPreview: true }, { recipeId: locked.id }])

    const page = await getProductPage(c.handle, p.slug)
    expect(page?.recipes.map((r) => r.id)).toEqual([preview.id, locked.id])
    const serialized = JSON.stringify(page)
    expect(serialized).not.toContain('secret flour')
    expect(serialized).not.toContain('Secret step')
  })

  it('returns a full recipe only for a preview of a published product', async () => {
    const c = await makeCreator()
    const locked = await makeRecipe(c.id)
    const preview = await makeRecipe(c.id)
    const p = await makeProduct(c.id, [{ recipeId: preview.id, isPreview: true }, { recipeId: locked.id }])

    const full = await getPreviewRecipe(c.handle, p.slug, preview.slug)
    expect(full?.recipe.ingredients[0]?.item).toBe('secret flour')
    expect(await getPreviewRecipe(c.handle, p.slug, locked.slug)).toBeNull()
  })

  it('hides previews of draft and archived products', async () => {
    const c = await makeCreator()
    const r = await makeRecipe(c.id)
    for (const status of ['draft', 'archived'] as const) {
      const p = await makeProduct(c.id, [{ recipeId: r.id, isPreview: true }], { status })
      expect(await getPreviewRecipe(c.handle, p.slug, r.slug)).toBeNull()
      expect(await getProductPage(c.handle, p.slug)).toBeNull()
    }
  })

  it('hides unpublished recipes, even when marked as preview', async () => {
    const c = await makeCreator()
    const draft = await makeRecipe(c.id, { isPublished: false })
    const p = await makeProduct(c.id, [{ recipeId: draft.id, isPreview: true }])
    expect(await getPreviewRecipe(c.handle, p.slug, draft.slug)).toBeNull()
    expect((await getProductPage(c.handle, p.slug))?.recipes).toEqual([])
  })

  it("doesn't mix up creators: a preview is only reachable under its own creator's handle", async () => {
    const a = await makeCreator()
    const b = await makeCreator()
    const r = await makeRecipe(a.id)
    const p = await makeProduct(a.id, [{ recipeId: r.id, isPreview: true }])
    expect(await getPreviewRecipe(b.handle, p.slug, r.slug)).toBeNull()
    expect(await getProductPage(b.handle, p.slug)).toBeNull()
  })

  it('shows nothing for a suspended creator', async () => {
    const c = await makeCreator({ status: 'suspended' })
    const r = await makeRecipe(c.id)
    const p = await makeProduct(c.id, [{ recipeId: r.id, isPreview: true }])
    expect(await getStorefront(c.handle)).toBeNull()
    expect(await getProductPage(c.handle, p.slug)).toBeNull()
    expect(await getPreviewRecipe(c.handle, p.slug, r.slug)).toBeNull()
  })

  it('storefront lists live products with published recipe counts and up to 6 free recipes', async () => {
    const c = await makeCreator()
    const recipes = await Promise.all(Array.from({ length: 8 }, () => makeRecipe(c.id)))
    const hidden = await makeRecipe(c.id, { isPublished: false })
    await makeProduct(c.id, [
      ...recipes.slice(0, 4).map((r) => ({ recipeId: r.id, isPreview: true })),
      { recipeId: hidden.id },
    ])
    await makeProduct(
      c.id,
      recipes.slice(4).map((r) => ({ recipeId: r.id, isPreview: true })),
    )
    await makeProduct(c.id, [{ recipeId: recipes[0]!.id }], { status: 'draft' })

    const store = await getStorefront(c.handle)
    expect(store?.products.map((p) => p.recipeCount)).toEqual([4, 4])
    expect(store?.freeRecipes).toHaveLength(6)
    expect(JSON.stringify(store)).not.toContain('secret flour')
  })

  it('a locked recipe teaser has counts, never ingredients or steps', async () => {
    const c = await makeCreator()
    const locked = await makeRecipe(c.id)
    const p = await makeProduct(c.id, [{ recipeId: locked.id }])
    const teaser = await getRecipeTeaser(c.handle, p.slug, locked.slug)
    expect(teaser?.recipe.title).toBe(locked.title)
    expect(teaser?.recipe.ingredientCount).toBe(1)
    expect(JSON.stringify(teaser)).not.toContain('secret flour')
    expect(Object.keys(teaser?.recipe ?? {})).not.toContain('ingredients')
    expect(Object.keys(teaser?.recipe ?? {})).not.toContain('steps')
  })

  it('no teaser for draft recipes, unpublished products or the wrong creator', async () => {
    const a = await makeCreator()
    const b = await makeCreator()
    const draft = await makeRecipe(a.id, { isPublished: false })
    const r = await makeRecipe(a.id)
    const live = await makeProduct(a.id, [{ recipeId: draft.id }, { recipeId: r.id }])
    const hidden = await makeProduct(a.id, [{ recipeId: r.id }], { status: 'draft' })
    expect(await getRecipeTeaser(a.handle, live.slug, draft.slug)).toBeNull()
    expect(await getRecipeTeaser(a.handle, hidden.slug, r.slug)).toBeNull()
    expect(await getRecipeTeaser(b.handle, live.slug, r.slug)).toBeNull()
  })
})

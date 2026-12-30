import { describe, expect, it } from 'vitest'
import { listOwnRecipes } from '@/lib/dal/recipes'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

describe('studio recipe list', () => {
  it('tells which published recipes are on the storefront', async () => {
    const me = await makeCreator()
    const sold = await makeRecipe(me.id)
    const loose = await makeRecipe(me.id)
    const inDraft = await makeRecipe(me.id)
    const soldIn = await makeProduct(me.id, [{ recipeId: sold.id }], { status: 'published' })
    await makeProduct(me.id, [{ recipeId: inDraft.id }], { status: 'draft' })

    const live = Object.fromEntries((await listOwnRecipes(me)).map((r) => [r.id, r.liveProductSlug]))
    expect(live).toEqual({ [sold.id]: soldIn.slug, [loose.id]: null, [inDraft.id]: null })
  })
})

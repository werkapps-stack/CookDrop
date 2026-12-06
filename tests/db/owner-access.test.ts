import { describe, expect, it } from 'vitest'
import { getOwnProduct, saveProduct, setProductStatus } from '@/lib/dal/products'
import { createRecipe, deleteRecipe, getOwnRecipe, saveRecipe } from '@/lib/dal/recipes'
import { emptyRecipe } from '@/lib/schemas/recipe'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const product = (recipeIds: string[], previews: string[] = []) => ({
  type: 'cookbook' as const,
  title: 'Dinners',
  slug: `dinners-${crypto.randomUUID().slice(0, 6)}`,
  description: '',
  coverPath: null,
  priceCents: 1900,
  interval: null,
  recipes: recipeIds.map((recipeId) => ({ recipeId, isPreview: previews.includes(recipeId) })),
})

describe('studio access (owner only)', () => {
  it("another creator can't read, edit or delete my recipe", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const r = await makeRecipe(me.id)
    expect(await getOwnRecipe(other, r.id)).toBeNull()
    expect(await saveRecipe(other, r.id, { ...emptyRecipe(), title: 'Hijacked' })).toEqual({
      ok: false,
      error: 'notFound',
    })
    expect(await deleteRecipe(other, r.id)).toBe(false)
    expect((await getOwnRecipe(me, r.id))?.title).toBe(r.title)
  })

  it("can't put another creator's recipe into my product", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const theirs = await makeRecipe(other.id)
    expect(await saveProduct(me, null, product([theirs.id]))).toEqual({ ok: false, error: 'invalid' })
  })

  it("can't edit or publish another creator's product", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const r = await makeRecipe(other.id)
    const p = await makeProduct(other.id, [{ recipeId: r.id }], { status: 'draft' })
    expect(await getOwnProduct(me, p.id)).toBeNull()
    expect(await saveProduct(me, p.id, product([]))).toEqual({ ok: false, error: 'notFound' })
    expect(await setProductStatus(me, p.id, 'published')).toEqual({ ok: false, error: 'notFound' })
  })

  it("rejects images from someone else's folder", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const id = await createRecipe(me)
    expect(await saveRecipe(me, id, { ...emptyRecipe(), photoPath: `${other.id}/recipe/x.webp` })).toEqual({
      ok: false,
      error: 'invalid',
    })
  })
})

describe('recipes', () => {
  it('slug follows the title until published, then stays', async () => {
    const me = await makeCreator()
    const id = await createRecipe(me)
    const ready = {
      ...emptyRecipe(),
      title: 'Lemon Pasta',
      ingredients: [{ group: null, amount: 200, unit: 'g', item: 'pasta', note: '' }],
      steps: [{ text: 'Boil.', timer_seconds: null }],
    }
    await saveRecipe(me, id, ready)
    expect((await getOwnRecipe(me, id))?.slug).toBe('lemon-pasta')
    await saveRecipe(me, id, { ...ready, isPublished: true })
    await saveRecipe(me, id, { ...ready, title: 'Zesty Lemon Pasta', isPublished: true })
    expect((await getOwnRecipe(me, id))?.slug).toBe('lemon-pasta')
  })

  it('makes slugs unique per creator', async () => {
    const me = await makeCreator()
    const [a, b] = [await createRecipe(me), await createRecipe(me)]
    await saveRecipe(me, a, { ...emptyRecipe(), title: 'Soup' })
    await saveRecipe(me, b, { ...emptyRecipe(), title: 'Soup' })
    expect([(await getOwnRecipe(me, a))?.slug, (await getOwnRecipe(me, b))?.slug]).toEqual(['soup', 'soup-2'])
  })

  it("won't publish an incomplete recipe", async () => {
    const me = await makeCreator()
    const id = await createRecipe(me)
    expect(await saveRecipe(me, id, { ...emptyRecipe(), isPublished: true })).toEqual({
      ok: false,
      error: 'notReady',
      problems: ['title', 'ingredients', 'steps'],
    })
  })
})

describe('products', () => {
  it('saves recipes in order with previews and reorders them', async () => {
    const me = await makeCreator()
    const [a, b, c] = [await makeRecipe(me.id), await makeRecipe(me.id), await makeRecipe(me.id)]
    const saved = await saveProduct(me, null, product([a.id, b.id, c.id], [b.id]))
    if (!saved.ok) throw new Error(saved.error)
    await saveProduct(me, saved.id, product([c.id, a.id, b.id], [b.id]))
    const p = await getOwnProduct(me, saved.id)
    expect(p?.recipes).toEqual([
      { recipeId: c.id, isPreview: false },
      { recipeId: a.id, isPreview: false },
      { recipeId: b.id, isPreview: true },
    ])
  })

  it('rejects a slug already used by another of my products', async () => {
    const me = await makeCreator()
    const first = product([])
    await saveProduct(me, null, first)
    expect(await saveProduct(me, null, { ...first, title: 'Other' })).toEqual({ ok: false, error: 'slugTaken' })
  })

  it('needs at least one published recipe to publish', async () => {
    const me = await makeCreator()
    const draft = await makeRecipe(me.id, { isPublished: false })
    const saved = await saveProduct(me, null, product([draft.id]))
    if (!saved.ok) throw new Error(saved.error)
    expect(await setProductStatus(me, saved.id, 'published')).toEqual({ ok: false, error: 'productEmpty' })
  })
})

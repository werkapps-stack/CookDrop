import { describe, expect, it } from 'vitest'
import { and, eq, sql } from 'drizzle-orm'
import { entitlements, recipeOpens, shoppingListItems, user } from '@/db/schema'
import {
  canOpenRecipe,
  listFavorites,
  listRecentlyOpened,
  recordOpen,
  searchRecipes,
  setFavorite,
  toPrefixQuery,
} from '@/lib/dal/library'
import { addRecipeToList, clearCheckedItems, listShoppingItems, setItemChecked } from '@/lib/dal/shopping-list'
import { db } from '@/lib/db'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

async function buyer() {
  const [u] = await db
    .insert(user)
    .values({ email: `b-${crypto.randomUUID().slice(0, 8)}@test.cookdrop.app` })
    .returning({ id: user.id })
  return u!.id
}

/** A cookbook with a quick vegan pasta and a slow stew, a draft, and one buyer who owns it. */
async function setup() {
  const creator = await makeCreator()
  const pasta = await makeRecipe(creator.id, {
    title: 'Lemon pasta',
    servings: 2,
    prepMinutes: 5,
    cookMinutes: 10,
    diets: ['vegan'],
    tags: ['weeknight'],
    ingredients: [
      { group: null, amount: 200, unit: 'g', item: 'spaghetti', note: '' },
      { group: null, amount: 1, unit: '', item: 'lemon', note: '' },
      { group: null, amount: null, unit: '', item: 'salt', note: 'to taste' },
    ],
  })
  const stew = await makeRecipe(creator.id, {
    title: 'Beef stew',
    cookMinutes: 120,
    ingredients: [
      { group: null, amount: 0.5, unit: 'kg', item: 'beef', note: '' },
      { group: null, amount: 2, unit: '', item: 'Tomatoes', note: '' },
    ],
  })
  const draft = await makeRecipe(creator.id, { title: 'Secret pasta', isPublished: false })
  const product = await makeProduct(creator.id, [{ recipeId: pasta.id }, { recipeId: stew.id }, { recipeId: draft.id }])
  const owner = await buyer()
  await db.insert(entitlements).values({ buyerId: owner, productId: product.id })
  return { creator, pasta, stew, draft, product, owner }
}

const ids = (r: { results: { id: string }[] }) => r.results.map((x) => x.id).sort()

describe('search', () => {
  it('finds bought recipes by title, ingredient prefix or tag, never drafts', async () => {
    const { owner, pasta, stew } = await setup()
    expect(ids(await searchRecipes(owner, {}))).toEqual([pasta.id, stew.id].sort())
    expect(ids(await searchRecipes(owner, { q: 'past' }))).toEqual([pasta.id])
    expect(ids(await searchRecipes(owner, { q: 'spag' }))).toEqual([pasta.id])
    expect(ids(await searchRecipes(owner, { q: 'tomatoes' }))).toEqual([stew.id])
    expect(ids(await searchRecipes(owner, { q: 'weeknight lemon' }))).toEqual([pasta.id])
    expect(ids(await searchRecipes(owner, { q: 'secret' }))).toEqual([])
  })

  it('filters by time, diet and tag, and returns the chips for the whole scope', async () => {
    const { owner, pasta } = await setup()
    expect(ids(await searchRecipes(owner, { time: 15 }))).toEqual([pasta.id])
    expect(ids(await searchRecipes(owner, { diet: 'vegan' }))).toEqual([pasta.id])
    const found = await searchRecipes(owner, { tag: 'weeknight' })
    expect(ids(found)).toEqual([pasta.id])
    expect(found).toMatchObject({ diets: ['vegan'], tags: ['weeknight'], total: 2 })
  })

  it('sorts quickest first with unknown times last', async () => {
    const { owner, pasta, stew } = await setup()
    expect((await searchRecipes(owner, { sort: 'quickest' })).results.map((r) => r.id)).toEqual([pasta.id, stew.id])
  })

  it('gives another buyer and a lapsed subscriber nothing', async () => {
    const { owner } = await setup()
    expect((await searchRecipes(await buyer(), {})).total).toBe(0)
    await db
      .update(entitlements)
      .set({ currentPeriodEnd: sql`now() - interval '1 day'` })
      .where(eq(entitlements.buyerId, owner))
    expect((await searchRecipes(owner, {})).total).toBe(0)
  })

  it('narrows to one cookbook', async () => {
    const { owner, creator, pasta, product } = await setup()
    const other = await makeProduct(creator.id, [{ recipeId: pasta.id }])
    await db.insert(entitlements).values({ buyerId: owner, productId: other.id })
    expect(ids(await searchRecipes(owner, {}, other.id))).toEqual([pasta.id])
    expect((await searchRecipes(owner, {}, product.id)).total).toBe(2)
  })

  it('only letters and digits reach to_tsquery', () => {
    expect(toPrefixQuery("Tomatoes & !bread | 'x:*")).toBe('tomato:* & bread:* & x:*')
    expect(toPrefixQuery(' &|! ')).toBeNull()
  })
})

describe('shopping list', () => {
  it('adds a bought recipe scaled, and merges a second add', async () => {
    const { owner, pasta } = await setup()
    expect(await addRecipeToList(owner, pasta.id, 4, 'metric')).toBe('added')
    expect(await addRecipeToList(owner, pasta.id, 2, 'metric')).toBe('added')
    const items = await listShoppingItems(owner)
    expect(items.map(({ item, amount, unit }) => ({ item, amount, unit }))).toEqual([
      { item: 'spaghetti', amount: 600, unit: 'g' },
      { item: 'lemon', amount: 3, unit: '' },
      { item: 'salt', amount: null, unit: '' },
    ])
  })

  it('converts to the chosen system and merges compatible units (0.5 kg beef + 200 g beef)', async () => {
    const { owner, creator, stew, product } = await setup()
    const more = await makeRecipe(creator.id, {
      ingredients: [{ group: null, amount: 200, unit: 'g', item: 'beef', note: '' }],
    })
    await makeProduct(creator.id, [{ recipeId: more.id }]).then((p) =>
      db.insert(entitlements).values({ buyerId: owner, productId: p.id }),
    )
    await addRecipeToList(owner, stew.id, 2, 'metric')
    await addRecipeToList(owner, more.id, 2, 'metric')
    const beef = (await listShoppingItems(owner)).find((i) => i.item === 'beef')
    expect(beef).toMatchObject({ amount: 700, unit: 'g' })

    const us = await buyer()
    await db.insert(entitlements).values({ buyerId: us, productId: product.id })
    await addRecipeToList(us, stew.id, 2, 'us')
    const usBeef = (await listShoppingItems(us)).find((i) => i.item === 'beef')
    expect(usBeef?.unit).toBe('lb')
    expect(usBeef?.amount).toBeCloseTo(1.102, 3)
  })

  it("refuses recipes the buyer can't open", async () => {
    const { draft, pasta } = await setup()
    const stranger = await buyer()
    expect(await addRecipeToList(stranger, pasta.id, 2, 'metric')).toBe('notFound')
    expect(await listShoppingItems(stranger)).toEqual([])
    const { owner } = await setup()
    expect(await addRecipeToList(owner, draft.id, 2, 'metric')).toBe('notFound')
  })

  it('checked rows are not merged into, and clearing removes only them; nobody else can tick them', async () => {
    const { owner, pasta } = await setup()
    await addRecipeToList(owner, pasta.id, 2, 'metric')
    const spaghetti = (await listShoppingItems(owner)).find((i) => i.item === 'spaghetti')!
    await setItemChecked(await buyer(), spaghetti.id, true)
    expect((await listShoppingItems(owner)).find((i) => i.id === spaghetti.id)?.checked).toBe(false)
    await setItemChecked(owner, spaghetti.id, true)
    await addRecipeToList(owner, pasta.id, 2, 'metric')
    expect((await listShoppingItems(owner)).filter((i) => i.item === 'spaghetti')).toHaveLength(2)
    await clearCheckedItems(owner)
    const left = await listShoppingItems(owner)
    expect(left.filter((i) => i.item === 'spaghetti')).toEqual([
      expect.objectContaining({ checked: false, amount: 200 }),
    ])
  })

  it('two adds at once still merge', async () => {
    const { owner, pasta } = await setup()
    await Promise.all([addRecipeToList(owner, pasta.id, 2, 'metric'), addRecipeToList(owner, pasta.id, 2, 'metric')])
    expect((await listShoppingItems(owner)).filter((i) => i.item === 'spaghetti')).toEqual([
      expect.objectContaining({ amount: 400 }),
    ])
  })

  it('caps the list', async () => {
    const { owner, pasta } = await setup()
    await db
      .insert(shoppingListItems)
      .values(Array.from({ length: 299 }, (_, n) => ({ buyerId: owner, item: `thing ${n}` })))
    expect(await addRecipeToList(owner, pasta.id, 2, 'metric')).toBe('full')
  })
})

describe('favourites and opens', () => {
  it('lists favourites and recent opens only while the buyer can open them', async () => {
    const { owner, pasta, stew } = await setup()
    await setFavorite(owner, pasta.id, true)
    await setFavorite(owner, pasta.id, true)
    await recordOpen(owner, stew.id)
    await recordOpen(owner, pasta.id)
    expect((await listFavorites(owner)).map((r) => r.id)).toEqual([pasta.id])
    expect((await listRecentlyOpened(owner)).map((r) => r.id)).toEqual([pasta.id, stew.id])

    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, owner))
    expect(await listFavorites(owner)).toEqual([])
    expect(await listRecentlyOpened(owner)).toEqual([])

    await setFavorite(owner, pasta.id, false)
    await db.update(entitlements).set({ status: 'active' }).where(eq(entitlements.buyerId, owner))
    expect(await listFavorites(owner)).toEqual([])
  })

  it('one open row per buyer and recipe keeps the first open and moves the last', async () => {
    const { owner, pasta } = await setup()
    await recordOpen(owner, pasta.id)
    await db
      .update(recipeOpens)
      .set({ firstOpenedAt: sql`now() - interval '2 days'`, lastOpenedAt: sql`now() - interval '2 days'` })
      .where(eq(recipeOpens.buyerId, owner))
    await recordOpen(owner, pasta.id)
    const rows = await db
      .select()
      .from(recipeOpens)
      .where(and(eq(recipeOpens.buyerId, owner), eq(recipeOpens.recipeId, pasta.id)))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.lastOpenedAt.getTime() - rows[0]!.firstOpenedAt.getTime()).toBeGreaterThan(86_400_000)
  })

  it('canOpenRecipe: buyer yes, creator yes (drafts too), stranger no', async () => {
    const { owner, creator, pasta, draft } = await setup()
    expect(await canOpenRecipe(owner, pasta.id)).toBe(true)
    expect(await canOpenRecipe(owner, draft.id)).toBe(false)
    expect(await canOpenRecipe(creator.viewer.id, draft.id)).toBe(true)
    expect(await canOpenRecipe(await buyer(), pasta.id)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { accessibleOnWhite, contrastRatio } from '@/lib/color'
import { groupIngredients } from '@/lib/recipes/group'
import { detectTimerSeconds } from '@/lib/recipes/timer'
import { parsePrice, productSchema } from '@/lib/schemas/product'
import { emptyRecipe, publishProblems } from '@/lib/schemas/recipe'
import { slugify } from '@/lib/slug'

describe('detectTimerSeconds', () => {
  it.each([
    ['Bake for 25 minutes until golden.', 1500],
    ['Simmer 1 hour 30 minutes', 5400],
    ['Rest 1 hour and 15 mins', 4500],
    ['Cook 20-25 min, stirring', 1200],
    ['Boil for 90 seconds', 90],
    ['Chill 2 hrs', 7200],
    ['Roast 1.5 hours', 5400],
    ['Season and serve.', null],
    ['Use 2 tomatoes', null],
  ])('%j → %j', (text, seconds) => {
    expect(detectTimerSeconds(text)).toBe(seconds)
  })
})

describe('slugify', () => {
  it.each([
    ['Crème Brûlée, the easy way!', 'creme-brulee-the-easy-way'],
    ['Käsespätzle mit Röstzwiebeln', 'kasespatzle-mit-rostzwiebeln'],
    ['  High-Protein   Dinners ', 'high-protein-dinners'],
    ['Straße', 'strasse'],
    ['!!!', 'item'],
  ])('%j → %j', (text, slug) => {
    expect(slugify(text)).toBe(slug)
  })

  it('caps length without a trailing dash', () => {
    const slug = slugify('a'.repeat(59) + ' b')
    expect(slug.length).toBeLessThanOrEqual(60)
    expect(slug.endsWith('-')).toBe(false)
  })
})

describe('accessibleOnWhite', () => {
  it('keeps colours that already pass AA', () => {
    expect(accessibleOnWhite('#2F855A')).toBe('#2F855A')
  })

  it.each(['#E4572E', '#FFD700', '#FFFFFF', '#7FDBFF'])('darkens %s until AA', (hex) => {
    expect(contrastRatio(accessibleOnWhite(hex), '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
  })

  it('falls back for invalid input', () => {
    expect(accessibleOnWhite('tomato')).toBe('#C9461F')
  })
})

describe('groupIngredients', () => {
  it('groups consecutive rows and keeps flat indexes', () => {
    const i = (group: string | null, item: string) => ({ group, amount: null, unit: '', item, note: '' })
    const groups = groupIngredients([i(null, 'salt'), i('Sauce', 'tomato'), i('Sauce', 'garlic'), i(null, 'basil')])
    expect(groups.map((g) => [g.group, g.items.map((x) => x.index)])).toEqual([
      [null, [0]],
      ['Sauce', [1, 2]],
      [null, [3]],
    ])
  })
})

describe('publishProblems', () => {
  const ready = {
    ...emptyRecipe(),
    title: 'Pasta',
    ingredients: [{ group: null, amount: 200, unit: 'g', item: 'pasta', note: '' }],
    steps: [{ text: 'Boil.', timer_seconds: null }],
  }

  it('accepts a complete recipe and ignores blank rows', () => {
    expect(
      publishProblems({
        ...ready,
        ingredients: [...ready.ingredients, { group: null, amount: null, unit: '', item: '', note: '' }],
      }),
    ).toEqual([])
  })

  it('lists what is missing', () => {
    expect(publishProblems(emptyRecipe())).toEqual(['title', 'ingredients', 'steps'])
    expect(
      publishProblems({
        ...ready,
        ingredients: [...ready.ingredients, { group: null, amount: 2, unit: '', item: '', note: '' }],
      }),
    ).toEqual(['ingredientItem'])
  })
})

describe('products', () => {
  it.each([
    ['19', 1900],
    ['6,99', 699],
    ['6.9', 690],
    ['€ 12.50', 1250],
    ['abc', null],
    ['1.999', null],
  ])('parsePrice(%j) → %j', (text, cents) => {
    expect(parsePrice(text)).toBe(cents)
  })

  const base = {
    type: 'cookbook',
    title: 'Dinners',
    slug: 'dinners',
    description: '',
    coverPath: null,
    priceCents: 1900,
    interval: null,
    recipes: [],
  } as const
  const id = () => crypto.randomUUID()

  it('requires an interval exactly for subscriptions', () => {
    expect(productSchema.safeParse(base).success).toBe(true)
    expect(productSchema.safeParse({ ...base, type: 'subscription' }).success).toBe(false)
    expect(productSchema.safeParse({ ...base, interval: 'month' }).success).toBe(false)
  })

  it('allows at most 3 previews', () => {
    const recipes = Array.from({ length: 4 }, () => ({ recipeId: id(), isPreview: true }))
    expect(productSchema.safeParse({ ...base, recipes }).error?.issues[0]?.message).toBe('tooManyPreviews')
  })

  it('rejects prices under €1 and duplicate recipes', () => {
    expect(productSchema.safeParse({ ...base, priceCents: 99 }).success).toBe(false)
    const r = id()
    expect(
      productSchema.safeParse({
        ...base,
        recipes: [
          { recipeId: r, isPreview: false },
          { recipeId: r, isPreview: false },
        ],
      }).success,
    ).toBe(false)
  })
})

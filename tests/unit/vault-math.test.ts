import { describe, expect, it } from 'vitest'
import { formatClock } from '@/lib/format'
import { clampServings, displayQuantity, roundForDisplay, scaleQuantity } from '@/lib/recipes/scale'
import { aisleOf, groupByAisle, mergeIntoList, normaliseItem } from '@/lib/recipes/shopping'
import { ingredientsInStep } from '@/lib/recipes/step-ingredients'
import { addQuantities, canonicalUnit, detectSystem, toSystem } from '@/lib/recipes/units'

describe('scaleQuantity', () => {
  it('multiplies by new / base servings', () => {
    expect(scaleQuantity({ amount: 200, unit: 'g' }, 4, 6)).toEqual({ amount: 300, unit: 'g' })
  })
  it('keeps a missing amount ("to taste") as it is', () => {
    const q = { amount: null, unit: '' }
    expect(scaleQuantity(q, 2, 8)).toBe(q)
  })
  it.each([
    [0, 1],
    [51, 50],
    [3.6, 4],
    [Number.NaN, 1],
  ])('clamps servings %s to %s', (input, out) => expect(clampServings(input)).toBe(out))
})

describe('roundForDisplay', () => {
  it.each([
    [312.4, 'g', 312],
    [10.6, 'g', 11],
    [7.25, 'g', 7.3],
    [0.02, 'g', 0.1],
    [4.44, 'ml', 4.4],
    [1.2345, 'kg', 1.23],
    [0.3, 'cup', 1 / 3],
    [1.7, 'cup', 1 + 2 / 3],
    [0.9, 'tbsp', 1],
    [0.05, 'tsp', 1 / 8],
    [2.6, 'oz', 2.5],
    [1.3, 'lb', 1.25],
    [1.3, '', 1.5],
    [0.2, 'clove', 0.5],
    [2.74, 'piece', 2.5],
  ])('%s %s → %s', (amount, unit, out) => expect(roundForDisplay(amount, unit)).toBeCloseTo(out, 5))
})

describe('displayQuantity', () => {
  it('shows an untouched amount exactly as written', () => {
    expect(displayQuantity({ amount: 12.5, unit: 'g' }, 2, 2, 'metric')).toEqual({ amount: '12.5', unit: 'g' })
  })
  it('scales and rounds eggs to the nearest half', () => {
    expect(displayQuantity({ amount: 3, unit: '' }, 4, 3, 'metric')).toEqual({ amount: '2½', unit: '' })
  })
  it('shows cups as kitchen fractions after scaling', () => {
    expect(displayQuantity({ amount: 1, unit: 'cup' }, 3, 2, 'us')).toEqual({ amount: '⅔', unit: 'cup' })
  })
  it('converts grams to ounces in US', () => {
    expect(displayQuantity({ amount: 100, unit: 'g' }, 2, 2, 'us')).toEqual({ amount: '3½', unit: 'oz' })
  })
  it('leaves a missing amount blank', () => {
    expect(displayQuantity({ amount: null, unit: 'pinch' }, 2, 4, 'us')).toEqual({ amount: '', unit: 'pinch' })
  })
})

describe('units', () => {
  it.each([
    ['Tbsp.', 'tbsp'],
    ['cups', 'cup'],
    ['Fl  Oz', 'fl oz'],
    ['handvoll', 'handvoll'],
  ])('canonicalUnit(%s) = %s', (input, out) => expect(canonicalUnit(input)).toBe(out))

  it('converts weight to weight', () => {
    expect(toSystem({ amount: 1, unit: 'lb' }, 'metric')).toEqual({ amount: 453.59237, unit: 'g' })
    const kg = toSystem({ amount: 3, unit: 'lb' }, 'metric')
    expect(kg.unit).toBe('kg')
    expect(kg.amount).toBeCloseTo(1.361, 3)
    expect(toSystem({ amount: 500, unit: 'g' }, 'us').unit).toBe('lb')
  })
  it('converts volume to volume: ml to cups, tablespoons or teaspoons', () => {
    expect(toSystem({ amount: 250, unit: 'ml' }, 'us').unit).toBe('cup')
    expect(toSystem({ amount: 30, unit: 'ml' }, 'us').unit).toBe('tbsp')
    expect(toSystem({ amount: 5, unit: 'ml' }, 'us').unit).toBe('tsp')
    expect(toSystem({ amount: 2, unit: 'cups' }, 'metric')).toEqual({ amount: 473.176473, unit: 'ml' })
    expect(toSystem({ amount: 5, unit: 'cup' }, 'metric').unit).toBe('l')
  })
  it('keeps spoons, pinches, pieces and units already in the system', () => {
    for (const unit of ['tbsp', 'tsp', 'pinch', 'clove', '', 'handvoll']) {
      const q = { amount: 2, unit }
      expect(toSystem(q, 'us')).toBe(q)
      expect(toSystem(q, 'metric')).toBe(q)
    }
    const g = { amount: 200, unit: 'g' }
    expect(toSystem(g, 'metric')).toBe(g)
  })
  it('never adds volume to weight', () => {
    expect(addQuantities({ amount: 1, unit: 'cup' }, { amount: 100, unit: 'g' }, 'metric')).toBeNull()
  })
  it('detects the system most units belong to', () => {
    expect(detectSystem(['cup', 'cups', 'g', 'tbsp'])).toBe('us')
    expect(detectSystem(['g', 'ml', 'cup'])).toBe('metric')
    expect(detectSystem(['tbsp', 'pinch'])).toBe('metric')
  })
})

describe('mergeIntoList', () => {
  const flour = { id: 'a', item: 'Flour', amount: 200, unit: 'g' }

  it('merges 200 g + 0.5 kg flour into 700 g (spec example)', () => {
    const out = mergeIntoList([flour], [{ item: 'flour', amount: 0.5, unit: 'kg' }], 'metric')
    expect(out).toEqual({ updates: [{ id: 'a', amount: 700, unit: 'g' }], inserts: [] })
  })
  it('adds the same unit as written', () => {
    const oil = { id: 'b', item: 'olive oil', amount: 2, unit: 'tbsp' }
    expect(mergeIntoList([oil], [{ item: 'Olive oil', amount: 1, unit: 'Tbsp' }], 'us').updates).toEqual([
      { id: 'b', amount: 3, unit: 'tbsp' },
    ])
  })
  it('keeps incompatible units as separate rows', () => {
    const out = mergeIntoList([flour], [{ item: 'flour', amount: 1, unit: 'cup' }], 'metric')
    expect(out).toEqual({ updates: [], inserts: [{ item: 'flour', amount: 1, unit: 'cup' }] })
  })
  it('merges plurals and duplicates inside one recipe', () => {
    const out = mergeIntoList(
      [],
      [
        { item: 'Eggs', amount: 2, unit: '' },
        { item: 'egg', amount: 1, unit: '' },
      ],
      'metric',
    )
    expect(out.inserts).toEqual([{ item: 'Eggs', amount: 3, unit: '' }])
  })
  it('lets a row with an amount fill one "to taste", and ignores a second "to taste"', () => {
    const salt = { id: 'c', item: 'salt', amount: null, unit: '' }
    expect(mergeIntoList([salt], [{ item: 'salt', amount: 1, unit: 'tsp' }], 'metric').updates).toEqual([
      { id: 'c', amount: 1, unit: 'tsp' },
    ])
    expect(mergeIntoList([salt], [{ item: 'Salt', amount: null, unit: '' }], 'metric')).toEqual({
      updates: [],
      inserts: [],
    })
  })
  it('skips rows with no item name', () => {
    expect(mergeIntoList([], [{ item: '  ', amount: 1, unit: 'g' }], 'metric').inserts).toEqual([])
  })
  it('normalises names', () => {
    expect(normaliseItem('Cherry  Tomatoes!')).toBe('cherry tomato')
    expect(normaliseItem('Berries')).toBe('berry')
  })
})

describe('aisles', () => {
  it.each([
    ['Red onions', 'produce'],
    ['bell pepper', 'produce'],
    ['black pepper', 'spices'],
    ['chicken stock', 'pantry'],
    ['ground beef', 'meat'],
    ['garlic powder', 'spices'],
    ['egg whites', 'dairy'],
    ['extra virgin olive oil', 'pantry'],
    ['bay leaves', 'spices'],
    ['coconut milk', 'pantry'],
    ['lemon juice', 'produce'],
    ['dragonfruit jam glaze', 'other'],
  ])('%s → %s', (item, aisle) => expect(aisleOf(item)).toBe(aisle))

  it('groups in aisle order, alphabetical inside', () => {
    const groups = groupByAisle([{ item: 'salt' }, { item: 'onion' }, { item: 'garlic' }])
    expect(groups).toEqual([
      { aisle: 'produce', items: [{ item: 'garlic' }, { item: 'onion' }] },
      { aisle: 'spices', items: [{ item: 'salt' }] },
    ])
  })
})

describe('ingredientsInStep', () => {
  const items = ['extra virgin olive oil', 'Garlic cloves', 'Eggs', 'all-purpose flour', 'salt']
  it('finds ingredients by their main noun, in singular or plural', () => {
    expect(ingredientsInStep('Heat the oil and add the garlic.', items)).toEqual([0, 1])
    expect(ingredientsInStep('Whisk the egg with the flour', items)).toEqual([2, 3])
  })
  it('matches whole words only', () => {
    expect(ingredientsInStep('Add the salted butter', items)).toEqual([])
  })
})

describe('displayQuantity as written', () => {
  it('keeps units when no system is chosen, but still scales', () => {
    expect(displayQuantity({ amount: 1, unit: 'cup' }, 2, 4, null)).toEqual({ amount: '2', unit: 'cup' })
    expect(displayQuantity({ amount: 100, unit: 'g' }, 2, 2, null)).toEqual({ amount: '100', unit: 'g' })
  })
})

describe('formatClock', () => {
  it.each([
    [0, '0:00'],
    [95, '1:35'],
    [599.2, '10:00'],
    [3725, '1:02:05'],
  ])('%s s → %s', (s, out) => expect(formatClock(s)).toBe(out))
})

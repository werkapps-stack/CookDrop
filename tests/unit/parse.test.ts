import { describe, expect, it } from 'vitest'
import { parseIngredientBlock, parseIngredientLine } from '@/lib/recipes/parse'

const row = (amount: number | null, unit: string, item: string, note = '', group: string | null = null) => ({
  group,
  amount,
  unit,
  item,
  note,
})

describe('parseIngredientLine', () => {
  it.each([
    ['200 g flour', row(200, 'g', 'flour')],
    ['200g flour, sifted', row(200, 'g', 'flour', 'sifted')],
    ['1 1/2 cups milk', row(1.5, 'cup', 'milk')],
    ['½ tsp salt', row(0.5, 'tsp', 'salt')],
    ['2 tablespoons olive oil', row(2, 'tbsp', 'olive oil')],
    ['a cup of flour', row(1, 'cup', 'flour')],
    ['a pinch of salt', row(1, 'pinch', 'salt')],
    ['1 onion, finely chopped', row(1, '', 'onion', 'finely chopped')],
    ['3 cloves garlic (crushed)', row(3, 'clove', 'garlic', 'crushed')],
    ['400 ml coconut milk', row(400, 'ml', 'coconut milk')],
    ['1 can chickpeas, drained', row(1, 'can', 'chickpeas', 'drained')],
    ['8 fl oz cream', row(8, 'fl oz', 'cream')],
    ['Salt to taste', row(null, '', 'Salt', 'to taste')],
    ['- 2 eggs', row(2, '', 'eggs')],
    ['1. 100 g butter', row(100, 'g', 'butter')],
    ['2-3 tomatoes', row(2, '', 'tomatoes')],
    ['1 large lemon', row(1, '', 'large lemon')],
    ['garlic', row(null, '', 'garlic')],
    ['lemon juice', row(null, '', 'lemon juice')],
  ])('%j', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected)
  })
})

describe('parseIngredientBlock', () => {
  it('splits lines, skips blanks and reads group headers', () => {
    const text = `For the dough:
- 500 g flour
- 1 tsp salt

For the sauce:
400 g tomatoes
• 2 cloves garlic`
    expect(parseIngredientBlock(text)).toEqual([
      row(500, 'g', 'flour', '', 'For the dough'),
      row(1, 'tsp', 'salt', '', 'For the dough'),
      row(400, 'g', 'tomatoes', '', 'For the sauce'),
      row(2, 'clove', 'garlic', '', 'For the sauce'),
    ])
  })
})

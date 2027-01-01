import { betaStandardSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/standard-schema'
import { describe, expect, it } from 'vitest'
import { aiRecipeSchema, toDraft, type AiRecipe } from '@/lib/recipes/ai-draft'
import { recipeSchema } from '@/lib/schemas/recipe'

const ingredient = (over: Partial<AiRecipe['ingredients'][number]> = {}) => ({
  group: null,
  amount: 200,
  unit: 'g',
  item: 'red lentils',
  note: '',
  needs_review: false,
  ...over,
})

const answer = (over: Partial<AiRecipe> = {}): AiRecipe => ({
  title: 'Lentil soup',
  description: 'Cosy and quick.',
  servings: 4,
  prepMinutes: 10,
  cookMinutes: 25,
  ingredients: [ingredient()],
  steps: [{ text: 'Simmer 20 minutes.', timer_seconds: 1200 }],
  tags: ['soup'],
  diets: ['vegan'],
  ...over,
})

describe('aiRecipeSchema as sent to the API', () => {
  it('is a closed object schema that lists every field as required', () => {
    const schema = JSON.stringify(betaStandardSchemaOutputFormat(aiRecipeSchema))
    const parsed = JSON.parse(schema) as { schema: { type: string; required: string[] } }
    expect(parsed.schema.type).toBe('object')
    expect(parsed.schema.required).toEqual(expect.arrayContaining(['title', 'ingredients', 'steps', 'diets']))
    expect(schema).not.toMatch(/"(minimum|maximum|nullable)"/)
  })
})

describe('toDraft', () => {
  it('keeps a good answer as it is and fits the editor schema', () => {
    const draft = toDraft(answer())
    expect(draft).toMatchObject({ title: 'Lentil soup', servings: 4, review: [], diets: ['vegan'] })
    const recipe = { ...draft, photoPath: null, nutrition: null, reelUrl: '', isPublished: false }
    // recipeSchema strips the extra `review` key.
    expect(recipeSchema.safeParse(recipe).success).toBe(true)
  })

  it('flags missing and impossible amounts for review, not "to taste"', () => {
    const draft = toDraft(
      answer({
        ingredients: [
          ingredient({ item: 'olive oil', amount: null, unit: '', needs_review: true }),
          ingredient({ item: 'salt', amount: null, unit: '', note: 'to taste' }),
          ingredient({ item: 'water', amount: -1, unit: 'ml' }),
          ingredient({ item: 'flour', amount: 1e9 }),
          ingredient({ item: 'sugar', amount: 0.3333333 }),
        ],
      }),
    )
    expect(draft.review).toEqual(['olive oil', 'water', 'flour'])
    expect(draft.ingredients.map((i) => i.amount)).toEqual([null, null, null, null, 0.333])
  })

  it('clamps numbers, trims text, drops empty rows and repeats', () => {
    const draft = toDraft(
      answer({
        title: `  ${'T'.repeat(200)} `,
        servings: 0,
        prepMinutes: -5,
        cookMinutes: 99_999,
        ingredients: [ingredient({ item: '   ' }), ingredient({ group: '  ', unit: 'tablespoons-of-something-long' })],
        steps: [
          { text: '  ', timer_seconds: 5 },
          { text: 'Bake', timer_seconds: 0 },
        ],
        tags: ['Quick', 'quick', ' ', 'x'.repeat(40)],
        diets: ['vegan', 'vegan'],
      }),
    )
    expect(draft.title).toHaveLength(120)
    expect(draft).toMatchObject({ servings: 1, prepMinutes: 0, cookMinutes: 1440, diets: ['vegan'] })
    expect(draft.ingredients).toEqual([
      { group: null, amount: 200, unit: 'tablespoons-of-somet', item: 'red lentils', note: '' },
    ])
    expect(draft.steps).toEqual([{ text: 'Bake', timer_seconds: 1 }])
    expect(draft.tags).toEqual(['quick', 'x'.repeat(30)])
  })

  it('defaults servings to 2 when the caption does not say', () => {
    expect(toDraft(answer({ servings: null })).servings).toBe(2)
  })
})

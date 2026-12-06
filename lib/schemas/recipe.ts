import { z } from 'zod'

export const DIETS = [
  'vegan',
  'vegetarian',
  'pescatarian',
  'gluten_free',
  'dairy_free',
  'nut_free',
  'high_protein',
  'low_carb',
] as const
export type Diet = (typeof DIETS)[number]

const optionalMinutes = z.number().int().min(0).max(1440).nullable()

export const ingredientSchema = z.object({
  group: z.string().trim().max(60).nullable(),
  amount: z.number().positive().max(100_000).nullable(),
  unit: z.string().trim().max(20),
  item: z.string().trim().max(120),
  note: z.string().trim().max(120),
})
export type Ingredient = z.infer<typeof ingredientSchema>

export const stepSchema = z.object({
  text: z.string().trim().max(2000),
  timer_seconds: z.number().int().min(1).max(86_400).nullable(),
})
export type Step = z.infer<typeof stepSchema>

const macro = z.number().min(0).max(10_000).nullable()
export const nutritionSchema = z.object({ kcal: macro, protein_g: macro, carbs_g: macro, fat_g: macro }).nullable()
export type Nutrition = z.infer<typeof nutritionSchema>

/**
 * A recipe as the editor saves it. Drafts may be incomplete (autosave runs while typing);
 * `publishProblems` decides whether it can go live.
 */
export const recipeSchema = z.object({
  title: z.string().trim().max(120),
  description: z.string().trim().max(1000),
  photoPath: z.string().max(200).nullable(),
  servings: z.number().int().min(1).max(50),
  prepMinutes: optionalMinutes,
  cookMinutes: optionalMinutes,
  ingredients: z.array(ingredientSchema).max(100),
  steps: z.array(stepSchema).max(60),
  nutrition: nutritionSchema,
  tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20),
  diets: z.array(z.enum(DIETS)).max(DIETS.length),
  reelUrl: z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(500)]),
  isPublished: z.boolean(),
})
export type RecipeInput = z.infer<typeof recipeSchema>

/** Keys under "recipeEditor.problems" in messages/*.json. Empty means ready to publish. */
export function publishProblems(r: RecipeInput): string[] {
  const problems: string[] = []
  const filled = r.ingredients.filter((i) => i.item.trim() || i.amount !== null || i.unit.trim() || i.note.trim())
  if (!r.title.trim()) problems.push('title')
  if (!filled.some((i) => i.item.trim())) problems.push('ingredients')
  if (filled.some((i) => !i.item.trim())) problems.push('ingredientItem')
  if (!r.steps.some((s) => s.text.trim())) problems.push('steps')
  return problems
}

export const emptyRecipe = (): RecipeInput => ({
  title: '',
  description: '',
  photoPath: null,
  servings: 2,
  prepMinutes: null,
  cookMinutes: null,
  ingredients: [],
  steps: [],
  nutrition: null,
  tags: [],
  diets: [],
  reelUrl: '',
  isPublished: false,
})

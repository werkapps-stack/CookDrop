import { z } from 'zod'
import { DIETS, recipeSchema, type RecipeInput } from '@/lib/schemas/recipe'

/**
 * AI recipe import (spec: "AI recipe import"; DECISIONS D30). `aiRecipeSchema` is what the model
 * must return; it stays plain (no numeric bounds) so it converts cleanly to the API's JSON Schema.
 * `toDraft` then fits the answer into the editor's limits, so nothing the model says can break a save.
 */

export const CAPTION_MAX = 10_000

/** What the creator sends: the caption, and the reel URL (stored, never fetched). */
export const importInputSchema = z.object({
  caption: z.string().trim().min(1, 'captionEmpty').max(CAPTION_MAX, 'captionTooLong'),
  reelUrl: recipeSchema.shape.reelUrl.catch(''),
})

export const aiRecipeSchema = z.object({
  title: z.string(),
  description: z.string(),
  servings: z.number().nullable(),
  prepMinutes: z.number().nullable(),
  cookMinutes: z.number().nullable(),
  ingredients: z.array(
    z.object({
      group: z.string().nullable(),
      amount: z.number().nullable(),
      unit: z.string(),
      item: z.string(),
      note: z.string(),
      needs_review: z.boolean(),
    }),
  ),
  steps: z.array(z.object({ text: z.string(), timer_seconds: z.number().nullable() })),
  tags: z.array(z.string()),
  diets: z.array(z.enum(DIETS)),
})
export type AiRecipe = z.infer<typeof aiRecipeSchema>

export type RecipeDraft = Pick<
  RecipeInput,
  'title' | 'description' | 'servings' | 'prepMinutes' | 'cookMinutes' | 'ingredients' | 'steps' | 'tags' | 'diets'
> & {
  /** Ingredient texts whose amount the creator must check (shown in amber). */
  review: string[]
}

const text = (value: string, max: number) => value.trim().slice(0, max)
const whole = (value: number | null, min: number, max: number) =>
  value === null || !Number.isFinite(value) ? null : Math.min(max, Math.max(min, Math.round(value)))

export function toDraft(ai: AiRecipe): RecipeDraft {
  const review: string[] = []
  const ingredients = ai.ingredients
    .map((i) => {
      const item = text(i.item, 120)
      const valid = i.amount !== null && Number.isFinite(i.amount) && i.amount > 0 && i.amount <= 100_000
      // A quantity the model couldn't read, or one that makes no sense, is left for the creator.
      if (item && (i.needs_review || (i.amount !== null && !valid))) review.push(item)
      return {
        group: i.group?.trim() ? text(i.group, 60) : null,
        amount: valid ? Math.round(i.amount! * 1000) / 1000 : null,
        unit: text(i.unit, 20),
        item,
        note: text(i.note, 120),
      }
    })
    .filter((i) => i.item)
    .slice(0, 100)
  const steps = ai.steps
    .map((s) => ({ text: text(s.text, 2000), timer_seconds: whole(s.timer_seconds, 1, 86_400) }))
    .filter((s) => s.text)
    .slice(0, 60)
  const tags = [...new Set(ai.tags.map((t) => text(t, 30).toLowerCase()).filter(Boolean))].slice(0, 20)

  return {
    title: text(ai.title, 120),
    description: text(ai.description, 1000),
    servings: whole(ai.servings, 1, 50) ?? 2,
    prepMinutes: whole(ai.prepMinutes, 0, 1440),
    cookMinutes: whole(ai.cookMinutes, 0, 1440),
    ingredients,
    steps,
    tags,
    diets: [...new Set(ai.diets)],
    review: [...new Set(review)].filter((item) => ingredients.some((i) => i.item === item)),
  }
}

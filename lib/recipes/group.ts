import type { Ingredient } from '@/lib/schemas/recipe'

export type IngredientGroup = { group: string | null; items: { ingredient: Ingredient; index: number }[] }

/** Consecutive ingredients with the same group become one section; indexes point into the flat list. */
export function groupIngredients(ingredients: Ingredient[]): IngredientGroup[] {
  const groups: IngredientGroup[] = []
  ingredients.forEach((ingredient, index) => {
    const last = groups.at(-1)
    if (last && last.group === ingredient.group) last.items.push({ ingredient, index })
    else groups.push({ group: ingredient.group, items: [{ ingredient, index }] })
  })
  return groups
}

/** Rows with nothing typed in them (kept while editing, hidden everywhere else). */
export const isBlankIngredient = (i: Ingredient) =>
  !i.item.trim() && i.amount === null && !i.unit.trim() && !i.note.trim()

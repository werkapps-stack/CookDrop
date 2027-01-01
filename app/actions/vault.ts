'use server'

import { refresh } from 'next/cache'
import { z } from 'zod'
import type { ActionResult } from '@/lib/action-result'
import { canOpenRecipe, setFavorite } from '@/lib/dal/library'
import { rateLimit } from '@/lib/dal/rate-limit'
import { addRecipeToList, clearCheckedItems, setItemChecked } from '@/lib/dal/shopping-list'
import { requireViewer } from '@/lib/dal/viewer'
import { MAX_SERVINGS, MIN_SERVINGS } from '@/lib/recipes/scale'

const recipeId = z.uuid()

/** The heart on a recipe. Only recipes the viewer can open. */
export async function toggleFavorite(id: string, on: boolean): Promise<ActionResult> {
  const viewer = await requireViewer('/library')
  const input = z.object({ id: recipeId, on: z.boolean() }).safeParse({ id, on })
  if (!input.success || !(await canOpenRecipe(viewer.id, input.data.id))) return { ok: false, error: 'notFound' }
  await setFavorite(viewer.id, input.data.id, input.data.on)
  return { ok: true }
}

const addInput = z.object({
  id: recipeId,
  servings: z.number().int().min(MIN_SERVINGS).max(MAX_SERVINGS),
  system: z.enum(['metric', 'us']),
})

/** "Add to shopping list": the server re-reads the recipe; the browser only says which, how many and which units. */
export async function addToShoppingList(input: z.input<typeof addInput>): Promise<ActionResult> {
  const viewer = await requireViewer('/shopping-list')
  const parsed = addInput.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'notFound' }
  if (!(await rateLimit(`shopping-add:${viewer.id}`, 60, 60 * 60))) return { ok: false, error: 'rateLimited' }
  const result = await addRecipeToList(viewer.id, parsed.data.id, parsed.data.servings, parsed.data.system)
  return result === 'added' ? { ok: true } : { ok: false, error: result === 'full' ? 'listFull' : 'notFound' }
}

export async function checkShoppingItem(id: string, checked: boolean): Promise<ActionResult> {
  const viewer = await requireViewer('/shopping-list')
  const input = z.object({ id: z.uuid(), checked: z.boolean() }).safeParse({ id, checked })
  if (!input.success) return { ok: false, error: 'notFound' }
  await setItemChecked(viewer.id, input.data.id, input.data.checked)
  refresh()
  return { ok: true }
}

export async function clearCheckedShoppingItems(): Promise<ActionResult> {
  const viewer = await requireViewer('/shopping-list')
  await clearCheckedItems(viewer.id)
  refresh()
  return { ok: true }
}

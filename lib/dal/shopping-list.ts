import 'server-only'
import { and, asc, eq, sql } from 'drizzle-orm'
import { shoppingListItems } from '@/db/schema'
import { db } from '@/lib/db'
import { isBlankIngredient } from '@/lib/recipes/group'
import { scaleQuantity } from '@/lib/recipes/scale'
import { mergeIntoList } from '@/lib/recipes/shopping'
import { toSystem, type UnitSystem } from '@/lib/recipes/units'
import { getRecipeForUser } from './library'

/** Keeps one list from growing without bound (a few big shops' worth). */
export const MAX_LIST_ITEMS = 300

export async function listShoppingItems(userId: string) {
  return db
    .select({
      id: shoppingListItems.id,
      item: shoppingListItems.item,
      amount: shoppingListItems.amount,
      unit: shoppingListItems.unit,
      checked: shoppingListItems.checked,
    })
    .from(shoppingListItems)
    .where(eq(shoppingListItems.buyerId, userId))
    .orderBy(asc(shoppingListItems.createdAt))
}

/**
 * Adds a recipe's ingredients at the buyer's servings and units. The recipe is read here, never
 * taken from the browser, and only if the buyer may open it. Merges into unchecked rows; a lock
 * per buyer stops two taps from adding the same ingredient twice.
 */
export async function addRecipeToList(
  userId: string,
  recipeId: string,
  servings: number,
  system: UnitSystem,
): Promise<'added' | 'notFound' | 'full'> {
  const recipe = await getRecipeForUser(userId, recipeId)
  if (!recipe) return 'notFound'
  const additions = recipe.ingredients
    .filter((i) => !isBlankIngredient(i) && i.item.trim())
    .map((i) => ({ item: i.item, ...toSystem(scaleQuantity(i, recipe.servings, servings), system) }))

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`shopping:${userId}`}))`)
    const rows = await tx
      .select({
        id: shoppingListItems.id,
        item: shoppingListItems.item,
        amount: shoppingListItems.amount,
        unit: shoppingListItems.unit,
        checked: shoppingListItems.checked,
      })
      .from(shoppingListItems)
      .where(eq(shoppingListItems.buyerId, userId))
    const { updates, inserts } = mergeIntoList(
      rows.filter((r) => !r.checked),
      additions,
      system,
    )
    if (rows.length + inserts.length > MAX_LIST_ITEMS) return 'full'
    for (const u of updates)
      await tx
        .update(shoppingListItems)
        .set({ amount: u.amount, unit: u.unit })
        .where(and(eq(shoppingListItems.id, u.id), eq(shoppingListItems.buyerId, userId)))
    if (inserts.length)
      await tx.insert(shoppingListItems).values(
        // Rows of one insert share now(); a microsecond apart keeps them in recipe order.
        inserts.map((item, i) => ({
          ...item,
          buyerId: userId,
          recipeId,
          createdAt: sql`now() + ${i} * interval '1 microsecond'`,
        })),
      )
    return 'added'
  })
}

export async function setItemChecked(userId: string, itemId: string, checked: boolean) {
  await db
    .update(shoppingListItems)
    .set({ checked })
    .where(and(eq(shoppingListItems.id, itemId), eq(shoppingListItems.buyerId, userId)))
}

export async function clearCheckedItems(userId: string) {
  await db
    .delete(shoppingListItems)
    .where(and(eq(shoppingListItems.buyerId, userId), eq(shoppingListItems.checked, true)))
}

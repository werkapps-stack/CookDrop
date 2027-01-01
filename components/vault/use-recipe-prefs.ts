'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { z } from 'zod'
import { MAX_SERVINGS, MIN_SERVINGS } from '@/lib/recipes/scale'
import type { UnitSystem } from '@/lib/recipes/units'

/** Fired in this tab when we write; `storage` covers other tabs. */
const CHANGE = 'cookdrop:prefs'
const keyOf = (recipeId: string) => `cookdrop:recipe:${recipeId}`

const prefsSchema = z.object({
  servings: z.number().int().min(MIN_SERVINGS).max(MAX_SERVINGS).optional(),
  system: z.enum(['metric', 'us']).optional(),
})
type Stored = z.infer<typeof prefsSchema>

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGE, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGE, onChange)
  }
}

/** Used when local storage is blocked or full (some in-app browsers): the scaler works, it just forgets on reload. */
const memory = new Map<string, string>()

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    return memory.get(key) ?? null
  }
}

function write(key: string, value: string) {
  memory.set(key, value)
  try {
    localStorage.setItem(key, value)
  } catch {
    // Kept in memory only.
  }
  window.dispatchEvent(new Event(CHANGE))
}

function parse(raw: string | null): Stored {
  try {
    return prefsSchema.parse(JSON.parse(raw ?? '{}'))
  } catch {
    return {}
  }
}

export type RecipePrefs = { servings: number; system: UnitSystem | null }
type Patch = { servings?: number; system?: UnitSystem }

/**
 * The buyer's servings and units for one recipe, remembered in local storage (spec). `system`
 * stays null, meaning units as written, until the buyer picks one. The server render uses the
 * defaults and the browser swaps in the saved values without a hydration mismatch.
 */
export function useRecipePrefs(recipeId: string, baseServings: number): [RecipePrefs, (patch: Patch) => void] {
  const key = keyOf(recipeId)
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  )
  const stored = parse(raw)
  const update = useCallback((patch: Patch) => write(key, JSON.stringify({ ...parse(read(key)), ...patch })), [key])
  return [{ servings: stored.servings ?? baseServings, system: stored.system ?? null }, update]
}

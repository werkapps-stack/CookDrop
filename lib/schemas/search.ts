import { z } from 'zod'
import { DIETS } from './recipe'

export const SEARCH_SORTS = ['newest', 'quickest'] as const
export const TIME_LIMITS = [15, 30, 60] as const

/** Search and filters come from the URL; anything unreadable is dropped rather than an error. */
export const searchFiltersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  time: z.coerce
    .number()
    .refine((n): n is (typeof TIME_LIMITS)[number] => (TIME_LIMITS as readonly number[]).includes(n))
    .optional()
    .catch(undefined),
  diet: z.enum(DIETS).optional().catch(undefined),
  tag: z.string().trim().toLowerCase().min(1).max(30).optional().catch(undefined),
  sort: z.enum(SEARCH_SORTS).optional().catch(undefined),
})
export type SearchFilters = z.infer<typeof searchFiltersSchema>

export function parseSearchFilters(params: Record<string, string | string[] | undefined>): SearchFilters {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined
  return searchFiltersSchema.parse({
    q: first(params.q),
    time: first(params.time),
    diet: first(params.diet),
    tag: first(params.tag),
    sort: first(params.sort),
  })
}

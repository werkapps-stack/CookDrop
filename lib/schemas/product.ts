import { z } from 'zod'
import { SLUG_PATTERN } from '@/lib/slug'

export const MAX_PREVIEWS = 3

/** Product as the editor saves it. Publishing is a separate action. Messages are keys under "errors". */
export const productSchema = z
  .object({
    type: z.enum(['cookbook', 'subscription']),
    title: z.string().trim().min(1, 'titleRequired').max(120),
    slug: z.string().trim().toLowerCase().max(60).regex(SLUG_PATTERN, 'slugInvalid'),
    description: z.string().trim().max(2000),
    coverPath: z.string().max(200).nullable(),
    priceCents: z.number().int().min(100, 'priceMin').max(100_000, 'priceMax'),
    interval: z.enum(['month', 'year']).nullable(),
    // Order in the array is the order on the product page.
    recipes: z.array(z.object({ recipeId: z.uuid(), isPreview: z.boolean() })).max(300),
  })
  .refine((p) => (p.type === 'subscription') === (p.interval !== null), {
    path: ['interval'],
    message: 'intervalRequired',
  })
  .refine((p) => p.recipes.filter((r) => r.isPreview).length <= MAX_PREVIEWS, {
    path: ['recipes'],
    message: 'tooManyPreviews',
  })
  .refine((p) => new Set(p.recipes.map((r) => r.recipeId)).size === p.recipes.length, {
    path: ['recipes'],
    message: 'generic',
  })

export type ProductInput = z.infer<typeof productSchema>

/** "19" / "6,99" / "€ 6.99" → cents; null if unreadable. */
export function parsePrice(text: string): number | null {
  const m = text.replace(/[€\s]/g, '').match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/)
  if (!m) return null
  return Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0)
}

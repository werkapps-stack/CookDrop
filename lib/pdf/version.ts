import { createHash } from 'node:crypto'

/** What a cookbook PDF prints, in the shape the version needs (DECISIONS D32). */
export type PdfVersionInput = {
  productUpdatedAt: Date
  creatorName: string
  handle: string
  socials: Record<string, string | undefined>
  recipes: { id: string; updatedAt: Date }[]
  email: string
  locale: string
}

/**
 * Changes whenever anything printed changes: the product, a recipe (or which recipes are in it,
 * and their order), the creator's name, handle and links, the buyer's email or the language.
 */
export function pdfVersion(input: PdfVersionInput): string {
  const socials = Object.entries(input.socials)
    .filter(([, v]) => v)
    .sort(([a], [b]) => a.localeCompare(b))
  const printed = [
    LAYOUT_VERSION,
    input.productUpdatedAt.toISOString(),
    input.creatorName,
    input.handle,
    socials,
    input.recipes.map((r) => [r.id, r.updatedAt.toISOString()]),
    input.email.toLowerCase(),
    input.locale,
  ]
  return createHash('sha256').update(JSON.stringify(printed)).digest('hex').slice(0, 20)
}

/** Bump when the layout changes, so every cached PDF is rebuilt. */
const LAYOUT_VERSION = 1

/** "Pasta Night" → "pasta-night.pdf"; the slug is already ASCII. */
export const pdfFileName = (slug: string) => `${slug || 'cookbook'}.pdf`

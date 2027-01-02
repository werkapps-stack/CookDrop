import { describe, expect, it } from 'vitest'
import { pdfFileName, pdfVersion, type PdfVersionInput } from '@/lib/pdf/version'

const base: PdfVersionInput = {
  productUpdatedAt: new Date('2027-01-01T10:00:00Z'),
  creatorName: 'Marie',
  handle: 'marie.cooks',
  socials: { instagram: 'https://instagram.com/marie', tiktok: undefined },
  recipes: [
    { id: 'a', updatedAt: new Date('2027-01-01T09:00:00Z') },
    { id: 'b', updatedAt: new Date('2027-01-01T09:30:00Z') },
  ],
  email: 'buyer@example.com',
  locale: 'en',
}

describe('PDF version (D32)', () => {
  it('stays the same for the same content, whatever the order of links or email case', () => {
    const same = pdfVersion({
      ...base,
      socials: { tiktok: undefined, instagram: 'https://instagram.com/marie' },
      email: 'Buyer@Example.com',
    })
    expect(same).toBe(pdfVersion(base))
    expect(pdfVersion(base)).toMatch(/^[0-9a-f]{20}$/)
  })

  it.each<[string, Partial<PdfVersionInput>]>([
    ['the product', { productUpdatedAt: new Date('2027-01-02T10:00:00Z') }],
    ['the creator name', { creatorName: 'Marie B.' }],
    ['the handle', { handle: 'marie' }],
    ['a link', { socials: { instagram: 'https://instagram.com/marie2' } }],
    ['a recipe edit', { recipes: [base.recipes[0]!, { id: 'b', updatedAt: new Date('2027-01-02T00:00:00Z') }] }],
    ['the recipe order', { recipes: [base.recipes[1]!, base.recipes[0]!] }],
    ['a removed recipe', { recipes: [base.recipes[0]!] }],
    ['the email', { email: 'other@example.com' }],
    ['the language', { locale: 'de' }],
  ])('changes with %s', (_, change) => {
    expect(pdfVersion({ ...base, ...change })).not.toBe(pdfVersion(base))
  })

  it('names the file after the slug', () => {
    expect(pdfFileName('winter-pot')).toBe('winter-pot.pdf')
    expect(pdfFileName('')).toBe('cookbook.pdf')
  })
})

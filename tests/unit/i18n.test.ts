import { IntlMessageFormat } from 'intl-messageformat'
import { describe, expect, it } from 'vitest'
import de from '@/messages/de.json'
import en from '@/messages/en.json'
import { formatPrice } from '@/lib/format'
import { fromAcceptLanguage, pickLocale } from '@/lib/i18n/locale'
import { displayQuantity, formatQuantity } from '@/lib/recipes/scale'
import { aisleOf } from '@/lib/recipes/shopping'
import { canonicalUnit, unitLabel } from '@/lib/recipes/units'

describe('which language a visitor gets (D33)', () => {
  it.each([
    ['de-DE,de;q=0.9,en;q=0.8', 'de'],
    ['de-AT', 'de'],
    ['en-GB,en;q=0.9', 'en'],
    ['fr-FR,fr;q=0.9,de;q=0.7,en;q=0.5', 'de'],
    ['fr-FR,en;q=0.2,de;q=0.8', 'de'],
    ['en;q=0.5,de;q=0.5', 'en'],
    ['de;q=0,en', 'en'],
    ['fr, it', null],
    ['', null],
    [null, null],
  ])('Accept-Language %j → %s', (header, locale) => expect(fromAcceptLanguage(header)).toBe(locale))

  it('the saved choice beats the browser, and English is the fallback', () => {
    expect(pickLocale('en', 'de-DE')).toBe('en')
    expect(pickLocale('de', 'en-US')).toBe('de')
    expect(pickLocale('fr', 'de-DE')).toBe('de')
    expect(pickLocale(undefined, 'ja-JP')).toBe('en')
    expect(pickLocale(null, null)).toBe('en')
  })
})

describe('messages', () => {
  type Tree = { [key: string]: string | string[] | Tree | Tree[] }
  const leaves = (tree: unknown, prefix = ''): [string, string][] =>
    typeof tree === 'string'
      ? [[prefix, tree]]
      : Object.entries(tree as Tree).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k))

  it('German has exactly the English keys', () => {
    expect(leaves(de).map(([k]) => k)).toEqual(leaves(en).map(([k]) => k))
  })

  it('every message parses and takes the same arguments in both languages', () => {
    const args = (message: string, locale: string) => {
      const found = new Set<string>()
      const walk = (nodes: unknown[]) => {
        for (const node of nodes as { value?: unknown; options?: Record<string, { value: unknown[] }> }[]) {
          if (typeof node.value === 'string' && 'type' in node && node.type !== 0) found.add(node.value)
          for (const option of Object.values(node.options ?? {})) walk(option.value)
        }
      }
      walk(new IntlMessageFormat(message, locale, undefined, { ignoreTag: false }).getAst())
      return [...found].sort()
    }
    const german = new Map(leaves(de))
    for (const [key, message] of leaves(en)) {
      expect(args(german.get(key)!, 'de'), key).toEqual(args(message, 'en'))
    }
  })
})

describe('German amounts and units', () => {
  it('writes decimals with a comma, fractions as they are', () => {
    expect(formatQuantity(12.5, 'g', 'de')).toBe('12,5')
    expect(formatQuantity(12.5, 'g', 'en')).toBe('12.5')
    expect(formatQuantity(1.5, 'cup', 'de')).toBe(formatQuantity(1.5, 'cup', 'en'))
  })

  it('shows kitchen units in German and keeps metric ones', () => {
    expect(unitLabel('tbsp', 'de')).toBe('EL')
    expect(unitLabel('tsp', 'de')).toBe('TL')
    expect(unitLabel('g', 'de')).toBe('g')
    expect(unitLabel('tbsp', 'en')).toBe('tbsp')
    expect(displayQuantity({ amount: 2.5, unit: 'tbsp' }, 2, 2, null, 'de')).toEqual({ amount: '2½', unit: 'EL' })
    expect(displayQuantity({ amount: 0.25, unit: 'kg' }, 2, 2, null, 'de')).toEqual({ amount: '0,25', unit: 'kg' })
  })

  it.each([
    ['EL', 'tbsp'],
    ['Esslöffel', 'tbsp'],
    ['TL', 'tsp'],
    ['Gramm', 'g'],
    ['Prise', 'pinch'],
    ['Zehen', 'clove'],
    ['Stk.', 'piece'],
  ])('reads %s as %s', (written, stored) => expect(canonicalUnit(written)).toBe(stored))

  it('formats prices the German way', () => {
    const plain = (text: string) => text.replace(/\s/g, ' ')
    expect(plain(formatPrice(1900, 'eur', 'de'))).toBe('19 €')
    expect(plain(formatPrice(699, 'eur', 'de'))).toBe('6,99 €')
    expect(formatPrice(699, 'eur', 'en')).toBe('€6.99')
  })
})

describe('German ingredients find their aisle', () => {
  it.each([
    ['Zwiebeln', 'produce'],
    ['Äpfel', 'produce'],
    ['Sahne', 'dairy'],
    ['Eier', 'dairy'],
    ['Hähnchenbrust', 'meat'],
    ['Mehl', 'pantry'],
    ['Kokosmilch', 'pantry'],
    ['Lorbeerblatt', 'spices'],
    ['Salz', 'spices'],
    ['Backpapier', 'other'],
  ])('%s → %s', (item, aisle) => expect(aisleOf(item)).toBe(aisle))
})

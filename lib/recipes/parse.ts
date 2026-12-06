import type { Ingredient } from '@/lib/schemas/recipe'
import { AMOUNT_PATTERN, parseAmount } from './amount'

/** Unit spellings people use → the unit we store. Longest aliases are matched first. */
const UNIT_ALIASES: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  gr: 'g',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  millilitre: 'ml',
  milliliter: 'ml',
  millilitres: 'ml',
  milliliters: 'ml',
  l: 'l',
  litre: 'l',
  liter: 'l',
  litres: 'l',
  liters: 'l',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tbs: 'tbsp',
  cup: 'cup',
  cups: 'cup',
  oz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pound: 'lb',
  pounds: 'lb',
  'fl oz': 'fl oz',
  'fl. oz': 'fl oz',
  'fluid ounce': 'fl oz',
  'fluid ounces': 'fl oz',
  pinch: 'pinch',
  pinches: 'pinch',
  clove: 'clove',
  cloves: 'clove',
  can: 'can',
  cans: 'can',
  tin: 'can',
  tins: 'can',
  slice: 'slice',
  slices: 'slice',
  bunch: 'bunch',
  bunches: 'bunch',
  handful: 'handful',
  handfuls: 'handful',
  piece: 'piece',
  pieces: 'piece',
  pc: 'piece',
  pcs: 'piece',
  sprig: 'sprig',
  sprigs: 'sprig',
  stick: 'stick',
  sticks: 'stick',
  dash: 'dash',
  dashes: 'dash',
}

/** Units offered in the editor dropdown (free text is allowed too). */
export const COMMON_UNITS = [
  'g',
  'kg',
  'ml',
  'l',
  'tsp',
  'tbsp',
  'cup',
  'oz',
  'lb',
  'fl oz',
  'pinch',
  'clove',
  'can',
  'piece',
]

const UNIT_PATTERN = Object.keys(UNIT_ALIASES)
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.]/g, '\\.').replace(/ /g, '\\s+'))
  .join('|')

const LINE = new RegExp(
  `^(?<amount>${AMOUNT_PATTERN}|an?\\b)?\\s*(?:[-–]\\s*${AMOUNT_PATTERN})?\\s*(?<unit>(?:${UNIT_PATTERN})\\.?(?![a-z]))?\\s*(?:of\\s+)?(?<rest>.*)$`,
  'i',
)

const BULLET = /^\s*(?:[-*•·]|\d+[.)])\s+/

/** "200 g flour, sifted" → { amount: 200, unit: 'g', item: 'flour', note: 'sifted' } */
export function parseIngredientLine(line: string, group: string | null = null): Ingredient {
  const text = line.replace(BULLET, '').trim()
  const m = text.match(LINE)
  const rawAmount = m?.groups?.amount ?? ''
  let amount: number | null = /^an?$/i.test(rawAmount) ? 1 : rawAmount ? parseAmount(rawAmount) : null
  let unit = m?.groups?.unit
    ? (UNIT_ALIASES[m.groups.unit.toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ')] ?? '')
    : ''
  let rest = (m?.groups?.rest ?? text).trim()

  // "a pinch of salt" and "a lemon" both mean 1. An amount word with nothing after it isn't an ingredient ("a").
  if (!rest && !unit) {
    rest = text
    amount = null
    unit = ''
  }

  let note = ''
  const paren = rest.match(/^(.*?)\s*\((.+)\)\s*$/)
  if (paren) {
    rest = paren[1]!
    note = paren[2]!
  } else if (rest.includes(',')) {
    const i = rest.indexOf(',')
    note = rest.slice(i + 1).trim()
    rest = rest.slice(0, i)
  }
  const toTaste = rest.match(/^(.*?)\s+(to taste)$/i)
  if (toTaste) {
    rest = toTaste[1]!
    note = note ? `${toTaste[2]}, ${note}` : toTaste[2]!
  }

  return { group, amount, unit, item: rest.trim(), note: note.trim() }
}

/** A pasted block → rows. "For the sauce:" or any line ending in ":" starts a group. */
export function parseIngredientBlock(text: string): Ingredient[] {
  let group: string | null = null
  const rows: Ingredient[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(BULLET, '').trim()
    if (!line) continue
    if (line.endsWith(':')) {
      group = line.slice(0, -1).trim() || null
      continue
    }
    rows.push(parseIngredientLine(line, group))
  }
  return rows
}

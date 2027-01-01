/** Amounts as typed by people: "1/2", "1 1/2", "1½", "0,5", "½", "2-3" (takes the first). */

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 1 / 2,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '¼': 1 / 4,
  '¾': 3 / 4,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
}
const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join('')

/** One number: whole, decimal, fraction, mixed or unicode fraction. Exported for the line parser. */
export const AMOUNT_PATTERN = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?\\s*[${FRACTION_CHARS}]?|[${FRACTION_CHARS}])`

const SINGLE = new RegExp(`^${AMOUNT_PATTERN}`)

function parseSingle(token: string): number | null {
  const t = token.trim()
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (m) return Number(m[3]) === 0 ? null : Number(m[1]) + Number(m[2]) / Number(m[3])
  m = t.match(/^(\d+)\/(\d+)$/)
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2])
  m = t.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)?\\s*([${FRACTION_CHARS}])?$`))
  if (m && (m[1] || m[2])) return (m[1] ? Number(m[1].replace(',', '.')) : 0) + (m[2] ? UNICODE_FRACTIONS[m[2]]! : 0)
  return null
}

/** Parses the start of `text` as an amount. Returns null for empty or unreadable input. */
export function parseAmount(text: string): number | null {
  const match = text.trim().match(SINGLE)
  if (!match) return null
  const value = parseSingle(match[0])
  return value !== null && value > 0 && Number.isFinite(value) ? round(value, 4) : null
}

const NICE_FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
]

/** Readable amount: 1.5 → "1½", 0.333 → "⅓", 2.25 → "2¼", 0.125 → "⅛", 0.2 → "0.2". */
export function formatAmount(value: number | null): string {
  if (value === null) return ''
  const whole = Math.floor(value)
  const rest = value - whole
  if (rest < 0.01) return String(whole)
  const nice = NICE_FRACTIONS.find(([f]) => Math.abs(rest - f) < 0.01)
  if (nice) return whole === 0 ? nice[1] : `${whole}${nice[1]}`
  return String(round(value, 2))
}

export function round(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

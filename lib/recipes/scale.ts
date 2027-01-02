import { formatAmount, round } from './amount'
import { canonicalUnit, toSystem, unitLabel, type Quantity, type UnitSystem } from './units'

export const MIN_SERVINGS = 1
export const MAX_SERVINGS = 50

export const clampServings = (n: number) =>
  Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(n) || MIN_SERVINGS))

/** `newServings / baseServings` applied to an amount; amounts of null ("salt to taste") stay null. */
export function scaleQuantity(q: Quantity, baseServings: number, servings: number): Quantity {
  return q.amount === null ? q : { amount: (q.amount * servings) / baseServings, unit: q.unit }
}

const SPOONS_AND_CUPS = new Set(['cup', 'tbsp', 'tsp', 'fl oz'])
const FINE = new Set(['g', 'ml'])
const LARGE = new Set(['kg', 'l'])
const POUNDS_AND_OUNCES = new Set(['oz', 'lb'])
const KITCHEN_FRACTIONS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]

const toStep = (value: number, step: number) => Math.max(step, Math.round(value / step) * step)

/** Nearest ¼, ⅓, ½, ⅔ or ¾; tiny amounts become ⅛ rather than 0. */
function toKitchenFraction(value: number): number {
  const whole = Math.floor(value)
  const rest = value - whole
  const best = KITCHEN_FRACTIONS.reduce((a, b) => (Math.abs(b - rest) < Math.abs(a - rest) ? b : a))
  return whole + best || 1 / 8
}

/**
 * Display rounding (spec): fractions for cups and spoons, whole grams and millilitres above 10,
 * one decimal below; kg and l to two decimals; oz and lb to the nearest ¼; eggs, pieces and
 * everything else to the nearest ½.
 */
export function roundForDisplay(amount: number, unit: string): number {
  const u = canonicalUnit(unit)
  if (FINE.has(u)) return amount > 10 ? Math.round(amount) : Math.max(0.1, round(amount, 1))
  if (LARGE.has(u)) return Math.max(0.01, round(amount, 2))
  if (SPOONS_AND_CUPS.has(u)) return toKitchenFraction(amount)
  if (POUNDS_AND_OUNCES.has(u)) return toStep(amount, 1 / 4)
  return toStep(amount, 1 / 2)
}

/**
 * Metric amounts read as decimals ("12.5 g"; German "12,5 g"), everything else as kitchen
 * fractions ("1½ cup").
 */
export function formatQuantity(amount: number, unit: string, locale = 'en'): string {
  const u = canonicalUnit(unit)
  const text = FINE.has(u) || LARGE.has(u) ? String(round(amount, 2)) : formatAmount(amount)
  return locale === 'de' ? text.replace('.', ',') : text
}

/** A computed amount (scaled, converted or merged) rounded for display; "" for none. */
export const formatRounded = (q: Quantity, locale = 'en') =>
  q.amount === null ? '' : formatQuantity(roundForDisplay(q.amount, q.unit), q.unit, locale)

/**
 * What a buyer sees for one ingredient at their servings and system (`null`: units as written).
 * A quantity that is neither scaled nor converted shows exactly as the creator wrote it.
 */
export function displayQuantity(
  q: Quantity,
  baseServings: number,
  servings: number,
  system: UnitSystem | null,
  locale = 'en',
): { amount: string; unit: string } {
  if (q.amount === null) return { amount: '', unit: unitLabel(q.unit, locale) }
  const convert = (x: Quantity) => (system ? toSystem(x, system) : x)
  if (servings === baseServings && convert(q) === q) {
    return { amount: formatQuantity(q.amount, q.unit, locale), unit: unitLabel(q.unit, locale) }
  }
  const shown = convert(scaleQuantity(q, baseServings, servings))
  return { amount: formatRounded(shown, locale), unit: unitLabel(shown.unit, locale) }
}

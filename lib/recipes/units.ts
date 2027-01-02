/**
 * Units: the spellings we recognise, and Metric ↔ US conversion (spec: volume↔volume and
 * weight↔weight only, never volume↔weight; spoons, pinches and pieces stay as written).
 */

export type UnitSystem = 'metric' | 'us'

/** Unit spellings people use → the unit we store. Longest aliases are matched first. */
export const UNIT_ALIASES: Record<string, string> = {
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
  // German (D33)
  gramm: 'g',
  kilogramm: 'kg',
  el: 'tbsp',
  esslöffel: 'tbsp',
  tl: 'tsp',
  teelöffel: 'tsp',
  tasse: 'cup',
  tassen: 'cup',
  prise: 'pinch',
  prisen: 'pinch',
  zehe: 'clove',
  zehen: 'clove',
  dose: 'can',
  dosen: 'can',
  scheibe: 'slice',
  scheiben: 'slice',
  bund: 'bunch',
  handvoll: 'handful',
  stück: 'piece',
  stk: 'piece',
  zweig: 'sprig',
  zweige: 'sprig',
  stange: 'stick',
  stangen: 'stick',
  spritzer: 'dash',
}

/** How a stored unit reads in German; metric and US abbreviations read the same. */
const GERMAN_UNITS: Record<string, string> = {
  tsp: 'TL',
  tbsp: 'EL',
  cup: 'Tasse',
  pinch: 'Prise',
  clove: 'Zehe',
  can: 'Dose',
  slice: 'Scheibe',
  bunch: 'Bund',
  handful: 'Handvoll',
  piece: 'Stück',
  sprig: 'Zweig',
  stick: 'Stange',
  dash: 'Spritzer',
}

/** A stored unit as shown in this language ("tbsp" → "EL" in German). Unknown units show as written. */
export const unitLabel = (unit: string, locale: string) => (locale === 'de' ? (GERMAN_UNITS[unit] ?? unit) : unit)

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

type Dimension = 'mass' | 'volume'

/** Convertible units. `system: null` means it reads the same in both systems (spoons). Factors to g or ml. */
const CONVERTIBLE: Record<string, { dimension: Dimension; system: UnitSystem | null; factor: number }> = {
  g: { dimension: 'mass', system: 'metric', factor: 1 },
  kg: { dimension: 'mass', system: 'metric', factor: 1000 },
  oz: { dimension: 'mass', system: 'us', factor: 28.349523125 },
  lb: { dimension: 'mass', system: 'us', factor: 453.59237 },
  ml: { dimension: 'volume', system: 'metric', factor: 1 },
  l: { dimension: 'volume', system: 'metric', factor: 1000 },
  cup: { dimension: 'volume', system: 'us', factor: 236.5882365 },
  'fl oz': { dimension: 'volume', system: 'us', factor: 29.5735295625 },
  tbsp: { dimension: 'volume', system: null, factor: 14.78676478125 },
  tsp: { dimension: 'volume', system: null, factor: 4.92892159375 },
}

export type Quantity = { amount: number | null; unit: string }

/** The unit as we store it ("Tbsp." → "tbsp", "cups" → "cup"); unknown units come back trimmed. */
export function canonicalUnit(unit: string): string {
  const key = unit.trim().toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ')
  return UNIT_ALIASES[key] ?? unit.trim()
}

/** The system most of the recipe's convertible units belong to; metric when it's a tie or there are none. */
export function detectSystem(units: string[]): UnitSystem {
  let us = 0
  let metric = 0
  for (const u of units) {
    const system = CONVERTIBLE[canonicalUnit(u)]?.system
    if (system === 'us') us++
    else if (system === 'metric') metric++
  }
  return us > metric ? 'us' : 'metric'
}

/** The readable unit for an amount in g or ml: 1500 g → 1.5 kg, 300 ml in US → 1¼ cup. */
function bestUnit(base: number, dimension: Dimension, system: UnitSystem): Quantity {
  const pick = (unit: string) => ({ amount: base / CONVERTIBLE[unit]!.factor, unit })
  if (dimension === 'mass') {
    if (system === 'metric') return pick(base >= 1000 ? 'kg' : 'g')
    return pick(base >= CONVERTIBLE.lb!.factor ? 'lb' : 'oz')
  }
  if (system === 'metric') return pick(base >= 1000 ? 'l' : 'ml')
  // A hair under a quarter cup or a tablespoon still reads as one, so metric round numbers land well.
  if (base >= CONVERTIBLE.cup!.factor / 4 - 1) return pick('cup')
  if (base >= CONVERTIBLE.tbsp!.factor - 0.5) return pick('tbsp')
  return pick('tsp')
}

/** Converts a quantity into `system` if its unit belongs to the other one; everything else is unchanged. */
export function toSystem(q: Quantity, system: UnitSystem): Quantity {
  const unit = canonicalUnit(q.unit)
  const info = CONVERTIBLE[unit]
  if (q.amount === null || !info || info.system === null || info.system === system) return q
  return bestUnit(q.amount * info.factor, info.dimension, system)
}

/**
 * Adds two amounts of the same ingredient, or null when they can't be added (no amount,
 * different dimensions, unknown units). The same unit stays as written: 2 tbsp + 1 tbsp = 3 tbsp.
 */
export function addQuantities(a: Quantity, b: Quantity, system: UnitSystem): Quantity | null {
  if (a.amount === null || b.amount === null) return null
  const ua = canonicalUnit(a.unit)
  const ub = canonicalUnit(b.unit)
  if (ua === ub) return { amount: a.amount + b.amount, unit: ua }
  const ia = CONVERTIBLE[ua]
  const ib = CONVERTIBLE[ub]
  if (!ia || !ib || ia.dimension !== ib.dimension) return null
  return bestUnit(a.amount * ia.factor + b.amount * ib.factor, ia.dimension, system)
}

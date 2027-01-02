import { addQuantities, canonicalUnit, type Quantity, type UnitSystem } from './units'

export type ListItem = Quantity & { item: string }
export type Aisle = 'produce' | 'dairy' | 'meat' | 'pantry' | 'spices' | 'other'
export const AISLES: Aisle[] = ['produce', 'dairy', 'meat', 'pantry', 'spices', 'other']

/**
 * "Tomatoes" → "tomato", "berries" → "berry", "peaches" → "peach", "glass" stays. English plurals
 * only; German names are listed in both forms below (D33).
 */
export function singular(word: string): string {
  if (word === 'leaves') return 'leaf'
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && /(oes|shes|ches|xes)$/.test(word)) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1)
  return word
}

/** Lowercase singular words, punctuation dropped: "Cherry Tomatoes!" → ["cherry", "tomato"]. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(singular)
}

/** Key two list rows share when they are the same ingredient. */
export const normaliseItem = (item: string) => words(item).join(' ')

/**
 * Adds a recipe's ingredients to the list. Rows with the same name and units that can be added
 * merge (200 g + 0.5 kg flour = 700 g); a row without an amount ("salt to taste") takes the other's.
 * Returns the existing rows that changed and the rows to insert.
 */
export function mergeIntoList<T extends ListItem & { id: string }>(
  existing: T[],
  additions: ListItem[],
  system: UnitSystem,
): { updates: (Quantity & { id: string })[]; inserts: ListItem[] } {
  const rows: (ListItem & { id?: string; changed?: boolean })[] = existing.map((e) => ({ ...e }))
  for (const add of additions) {
    if (!add.item.trim()) continue
    const key = normaliseItem(add.item)
    let merged = false
    for (const row of rows) {
      if (normaliseItem(row.item) !== key) continue
      const sum =
        add.amount === null
          ? row
          : row.amount === null
            ? { amount: add.amount, unit: add.unit }
            : addQuantities(row, add, system)
      if (!sum) continue
      if (sum !== row) Object.assign(row, { amount: sum.amount, unit: sum.unit, changed: true })
      merged = true
      break
    }
    if (!merged) rows.push({ item: add.item.trim(), amount: add.amount, unit: canonicalUnit(add.unit) })
  }
  return {
    updates: rows.filter((r) => r.id && r.changed).map((r) => ({ id: r.id!, amount: r.amount, unit: r.unit })),
    inserts: rows.filter((r) => !r.id).map(({ item, amount, unit }) => ({ item, amount, unit })),
  }
}

/** Phrases whose aisle isn't their last word's (checked first). */
const PHRASES: [string, Aisle][] = [
  ['bell pepper', 'produce'],
  ['red pepper', 'produce'],
  ['green pepper', 'produce'],
  ['yellow pepper', 'produce'],
  ['coconut milk', 'pantry'],
  ['peanut butter', 'pantry'],
  ['tomato paste', 'pantry'],
  ['spring onion', 'produce'],
  ['bay leaf', 'spices'],
  ['kokosmilch', 'pantry'],
  ['lorbeerblatt', 'spices'],
]

const KEYWORDS: Record<Exclude<Aisle, 'other'>, string[]> = {
  produce: `onion shallot garlic ginger tomato potato carrot celery leek lemon lime orange apple banana pear
    berry strawberry blueberry raspberry avocado cucumber zucchini courgette eggplant aubergine squash pumpkin
    mushroom spinach lettuce kale cabbage broccoli cauliflower pea corn chili chilli scallion herb basil parsley
    cilantro coriander mint dill rosemary thyme sage chive arugula rocket beetroot radish fennel asparagus mango`.split(
    /\s+/,
  ),
  dairy: `milk butter cream cheese yogurt yoghurt parmesan mozzarella feta ricotta mascarpone halloumi egg yolk
    buttermilk`.split(/\s+/),
  meat: `chicken beef pork lamb veal bacon pancetta sausage chorizo turkey ham mince steak salmon tuna cod fish
    shrimp prawn anchovy mussel squid`.split(/\s+/),
  pantry: `flour sugar rice pasta spaghetti noodle oat bread breadcrumb oil vinegar stock broth bean lentil
    chickpea honey syrup mustard ketchup mayonnaise sauce yeast cocoa chocolate nut almond walnut cashew peanut
    seed tahini tofu tortilla couscous quinoa polenta cornstarch cornflour wine`.split(/\s+/),
  spices: `salt pepper peppercorn cumin paprika cinnamon turmeric oregano nutmeg curry cardamom clove saffron
    vanilla spice powder flake allspice`.split(/\s+/),
}
/** German names, singular and plural (German plurals don't follow one rule). */
const GERMAN_KEYWORDS: Record<Exclude<Aisle, 'other'>, string[]> = {
  produce: `zwiebel zwiebeln schalotte schalotten knoblauch knoblauchzehe ingwer tomate tomaten kartoffel kartoffeln
    karotte karotten möhre möhren sellerie lauch porree zitrone zitronen limette limetten orange orangen apfel äpfel
    banane bananen birne birnen beere beeren erdbeere erdbeeren heidelbeere heidelbeeren himbeere himbeeren avocado
    avocados gurke gurken zucchini aubergine auberginen kürbis pilz pilze champignon champignons spinat salat
    grünkohl kohl brokkoli blumenkohl erbse erbsen mais chili chilis frühlingszwiebel frühlingszwiebeln kräuter
    basilikum petersilie koriander minze dill rosmarin thymian salbei schnittlauch rucola rote bete radieschen
    fenchel spargel mango paprikaschote`.split(/\s+/),
  dairy: `milch butter sahne schlagsahne käse joghurt quark parmesan mozzarella feta ricotta mascarpone halloumi
    ei eier eigelb buttermilch schmand crème`.split(/\s+/),
  meat: `hähnchen hühnchen huhn hähnchenbrust rind rindfleisch schwein schweinefleisch lamm kalb speck wurst würstchen
    pute schinken hackfleisch hack steak lachs thunfisch kabeljau fisch garnele garnelen sardelle sardellen
    muschel muscheln tintenfisch`.split(/\s+/),
  pantry: `mehl zucker reis nudel nudeln pasta spaghetti haferflocken brot semmelbrösel paniermehl öl olivenöl
    essig brühe fond bohne bohnen linse linsen kichererbse kichererbsen honig sirup senf ketchup mayonnaise soße
    sauce hefe kakao schokolade nuss nüsse mandel mandeln walnuss walnüsse cashew erdnuss erdnüsse samen tahin tofu
    tortilla couscous quinoa polenta speisestärke stärke wein`.split(/\s+/),
  spices: `salz pfeffer kreuzkümmel kümmel paprikapulver zimt kurkuma oregano muskat muskatnuss curry kardamom
    nelke nelken safran vanille gewürz pulver chiliflocken piment`.split(/\s+/),
}

const AISLE_OF = new Map<string, Aisle>(
  [KEYWORDS, GERMAN_KEYWORDS].flatMap((keywords) =>
    (Object.entries(keywords) as [Aisle, string[]][]).flatMap(([aisle, list]) => list.map((w) => [singular(w), aisle])),
  ),
)

/**
 * Aisle by keyword. English puts the main noun last ("chicken stock" is stock, "garlic powder" is
 * a spice), so the last word we know decides.
 */
export function aisleOf(item: string): Aisle {
  const key = ` ${normaliseItem(item)} `
  const phrase = PHRASES.find(([p]) => key.includes(` ${p} `))
  if (phrase) return phrase[1]
  const known = words(item)
    .reverse()
    .find((w) => AISLE_OF.has(w))
  return known ? AISLE_OF.get(known)! : 'other'
}

/** Rows grouped in aisle order, each group alphabetical. */
export function groupByAisle<T extends { item: string }>(items: T[]): { aisle: Aisle; items: T[] }[] {
  return AISLES.map((aisle) => ({
    aisle,
    items: items.filter((i) => aisleOf(i.item) === aisle).sort((a, b) => a.item.localeCompare(b.item)),
  })).filter((g) => g.items.length > 0)
}

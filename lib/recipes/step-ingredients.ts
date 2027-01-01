import { words } from './shopping'
import { UNIT_ALIASES } from './units'

/** Words that describe or measure an ingredient rather than name it ("garlic cloves" is garlic). */
const NOT_NAMING = new Set([
  ...'fresh dried ground chopped minced sliced diced large small medium ripe whole finely roughly extra virgin plain all purpose unsalted salted light dark raw cooked frozen'.split(
    ' ',
  ),
  ...Object.values(UNIT_ALIASES),
])

/**
 * Indexes of the ingredients a step mentions, for cook mode. An ingredient matches when its
 * main noun (last naming word) or its whole name appears in the step: "Heat the oil" → "olive oil".
 */
export function ingredientsInStep(stepText: string, items: string[]): number[] {
  const step = ` ${words(stepText).join(' ')} `
  const found: number[] = []
  items.forEach((item, index) => {
    const naming = words(item).filter((w) => !NOT_NAMING.has(w))
    const head = naming.at(-1)
    if (!head) return
    if (step.includes(` ${naming.join(' ')} `) || step.includes(` ${head} `)) found.push(index)
  })
  return found
}

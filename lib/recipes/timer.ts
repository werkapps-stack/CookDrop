const UNIT_SECONDS: [RegExp, number][] = [
  [/^(?:hours?|hrs?|h)$/i, 3600],
  [/^(?:minutes?|mins?)$/i, 60],
  [/^(?:seconds?|secs?)$/i, 1],
]

const DURATION =
  /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:[.,]\d+)?)?\s*(hours?|hrs?|h|minutes?|mins?|seconds?|secs?)\b(?:\s*(?:and\s*)?(\d+)\s*(minutes?|mins?))?/i

/**
 * Suggests a timer from step text: "Bake for 25 minutes" → 1500, "1 hour 30 minutes" → 5400.
 * Ranges use the lower bound ("20-25 min" → 1200) so cooks check early.
 */
export function detectTimerSeconds(text: string): number | null {
  const m = text.match(DURATION)
  if (!m) return null
  const seconds = (value: string, unit: string) =>
    Number(value.replace(',', '.')) * (UNIT_SECONDS.find(([re]) => re.test(unit))?.[1] ?? 0)
  const total = seconds(m[1]!, m[2]!) + (m[3] && m[4] ? seconds(m[3], m[4]) : 0)
  return total >= 1 && total <= 86_400 ? Math.round(total) : null
}

/** Date helpers that depend only on the platform time zone (`TIME_ZONE`). Pure. */

/** Minutes a time zone is ahead of UTC at `at`. */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  return Math.round((local - at.getTime()) / 60_000)
}

/** The last second of `day` (YYYY-MM-DD) in `timeZone`, as an instant. */
export function endOfDay(day: string, timeZone: string): Date {
  const naive = new Date(`${day}T23:59:59Z`)
  return new Date(naive.getTime() - offsetMinutes(naive, timeZone) * 60_000)
}

/** `at` as YYYY-MM-DD in `timeZone`. */
export function dayIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

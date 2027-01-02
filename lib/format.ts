/** "€19" for whole amounts, "€6.99" otherwise. */
export function formatPrice(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100)
}

export const totalMinutes = (prep: number | null, cook: number | null) =>
  prep === null && cook === null ? null : (prep ?? 0) + (cook ?? 0)

type DurationT = (key: 'minutes' | 'hours' | 'hoursMinutes', values: Record<string, number>) => string

/** 45 → "45 min", 60 → "1 h", 75 → "1 h 15 min". Pass `useTranslations('units')`. */
export function formatDuration(minutes: number, t: DurationT): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return t('minutes', { n: m })
  return m === 0 ? t('hours', { h }) : t('hoursMinutes', { h, m })
}

/** Countdown display: 95 → "1:35", 3725 → "1:02:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds))
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

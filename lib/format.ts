/** "€19" for whole amounts, "€6.99" otherwise. */
export function formatPrice(cents: number, currency: string, locale = 'en'): string {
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

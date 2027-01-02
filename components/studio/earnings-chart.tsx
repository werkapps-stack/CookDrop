import { getFormatter, getLocale, getTranslations } from 'next-intl/server'
import { formatPrice } from '@/lib/format'

const W = 300
const H = 100

/**
 * Daily earnings for the last 30 days as one line (D28): no chart library, drawn on the server.
 * Each day has a hover target with its value; the same numbers are in a table below for screen
 * readers and phones.
 */
export async function EarningsChart({
  points,
  currency,
}: {
  points: Array<{ day: string; earnings: number }>
  currency: string
}) {
  const [t, format, locale] = await Promise.all([getTranslations('sales'), getFormatter(), getLocale()])
  const max = Math.max(...points.map((p) => p.earnings), 0)
  const step = points.length > 1 ? W / (points.length - 1) : W
  const y = (v: number) => (max === 0 ? H : H - (v / max) * H)
  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${y(p.earnings).toFixed(1)}`)
    .join(' ')
  const dayLabel = (day: string) => format.dateTime(new Date(`${day}T12:00:00Z`), { day: 'numeric', month: 'short' })
  const money = (cents: number) => formatPrice(cents, currency, locale)

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{t('chartTitle')}</figcaption>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between text-right text-xs text-muted-foreground tabular-nums">
          <span>{money(max)}</span>
          <span>{money(0)}</span>
        </div>
        <svg
          viewBox={`0 -4 ${W} ${H + 8}`}
          preserveAspectRatio="none"
          className="h-36 min-w-0 flex-1"
          role="img"
          aria-label={t('chartLabel', { max: money(max) })}
        >
          <line
            x1="0"
            x2={W}
            y1={H}
            y2={H}
            className="stroke-border"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="0"
            x2={W}
            y1={0}
            y2={0}
            className="stroke-border"
            strokeWidth="1"
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={path}
            fill="none"
            className="stroke-primary"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {points.map((p, i) => (
            <rect
              key={p.day}
              x={Math.max(0, i * step - step / 2)}
              y={-4}
              width={step / (i === 0 || i === points.length - 1 ? 2 : 1)}
              height={H + 8}
              fill="transparent"
            >
              <title>{`${dayLabel(p.day)}: ${money(p.earnings)}`}</title>
            </rect>
          ))}
        </svg>
      </div>
      <div className="flex justify-between pl-12 text-xs text-muted-foreground">
        <span>{points[0] && dayLabel(points[0].day)}</span>
        <span>{points.at(-1) && dayLabel(points.at(-1)!.day)}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t('chartTable')}</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 font-medium">{t('day')}</th>
              <th className="py-1 text-right font-medium">{t('earnings')}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.day} className="border-t">
                <td className="py-1">{dayLabel(p.day)}</td>
                <td className="py-1 text-right">{money(p.earnings)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

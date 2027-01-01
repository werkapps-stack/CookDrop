import { getTranslations } from 'next-intl/server'
import { TIME_ZONE } from '@/lib/config'
import { toCsv } from '@/lib/csv'
import { getOwnCreator } from '@/lib/dal/creators'
import { rateLimit } from '@/lib/dal/rate-limit'
import { listSales } from '@/lib/dal/sales'
import { getViewer } from '@/lib/dal/viewer'

/** Every sale of the signed-in creator as CSV (spec: sales dashboard "CSV export"; D28). */

const MAX_ROWS = 50_000
const COLUMNS = [
  'date',
  'product',
  'country',
  'currency',
  'total',
  'discount',
  'code',
  'tax',
  'platformFee',
  'stripeFee',
  'refunded',
  'earnings',
  'status',
] as const

const amount = (cents: number) => (cents / 100).toFixed(2)
// "2027-01-31 18:04" in Berlin time, which spreadsheets read as a date.
const when = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' })

export async function GET() {
  const viewer = await getViewer()
  const creator = viewer && (await getOwnCreator(viewer))
  if (!creator) return new Response('Sign in first', { status: 401 })
  if (!(await rateLimit(`sales-export:${creator.id}`, 20, 60 * 60))) {
    return new Response('Too many requests', { status: 429 })
  }

  const [t, tStatus, sales] = await Promise.all([
    getTranslations('sales.csv'),
    getTranslations('orderStatus'),
    listSales(creator, MAX_ROWS),
  ])
  const rows = sales.map((s) => [
    s.paidAt ? when.format(s.paidAt) : null,
    s.productTitle,
    s.buyerCountry,
    s.currency.toUpperCase(),
    amount(s.amountTotal),
    amount(s.amountDiscount),
    s.discountCode,
    amount(s.amountTax),
    amount(s.platformFee),
    amount(s.stripeFee),
    amount(s.refunded),
    amount(s.earnings),
    tStatus(s.status),
  ])
  const filename = `cookdrop-sales-${new Date().toISOString().slice(0, 10)}.csv`
  return new Response(toCsv([COLUMNS.map((c) => t(c)), ...rows]), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

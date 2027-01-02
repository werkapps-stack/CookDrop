import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { countOpenReports, getRevenue, listOrders } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { formatPrice } from '@/lib/format'
import { StatusBadge } from '@/components/order-status'
import { AdminShell, OrderList } from './admin-shell'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.overview'))('title'), robots: { index: false } }
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  )
}

const MONEY_ROWS = ['gross', 'refunded', 'tax', 'stripeFees', 'platformFees', 'creatorNet', 'kept'] as const

/** Platform revenue per currency, orders by status, and open disputes. */
async function Overview() {
  const admin = await requireAdmin()
  const locale = await getLocale()
  const [{ money, statuses }, disputes, openReports, t] = await Promise.all([
    getRevenue(admin),
    listOrders(admin, { status: 'disputed' }),
    countOpenReports(admin),
    getTranslations('admin.overview'),
  ])
  return (
    <AdminShell current="overview" title={t('title')}>
      {openReports > 0 && (
        <Link
          href="/admin/reports"
          className="self-start rounded-full bg-destructive/10 px-3 py-1.5 text-sm font-medium text-destructive focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {t('openReports', { count: openReports })}
        </Link>
      )}
      <section aria-labelledby="revenue" className="flex flex-col gap-3">
        <h2 id="revenue" className="text-xl">
          {t('revenue')}
        </h2>
        {money.length === 0 && <p className="text-muted-foreground">{t('noSales')}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {money.map((m) => (
            <dl key={m.currency} className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-card p-5 shadow-card">
              <dt className="text-muted-foreground">{t('orders')}</dt>
              <dd className="text-right tabular-nums">
                {m.orders} · {m.currency.toUpperCase()}
              </dd>
              {MONEY_ROWS.map((row) => (
                <div key={row} className="col-span-2 grid grid-cols-subgrid">
                  <dt className={row === 'kept' ? 'font-medium' : 'text-muted-foreground'}>{t(row)}</dt>
                  <dd className={`text-right tabular-nums ${row === 'kept' ? 'font-medium' : ''}`}>
                    {formatPrice(m[row], m.currency, locale)}
                  </dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t('keptHint')}</p>
      </section>

      {statuses.length > 0 && (
        <section aria-labelledby="statuses" className="flex flex-col gap-3">
          <h2 id="statuses" className="text-xl">
            {t('byStatus')}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {statuses.map((s) => (
              <li key={s.status}>
                <Link
                  href={`/admin/orders?status=${s.status}`}
                  className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <StatusBadge status={s.status} />
                  <span className="tabular-nums">{s.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="disputes" className="flex flex-col gap-3">
        <h2 id="disputes" className="text-xl">
          {t('disputes')}
        </h2>
        <OrderList orders={disputes} />
      </section>
    </AdminShell>
  )
}

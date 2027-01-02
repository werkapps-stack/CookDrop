import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFormatter, getLocale, getTranslations } from 'next-intl/server'
import { StatusBadge } from '@/components/order-status'
import { EmptyState, PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { EarningsChart } from '@/components/studio/earnings-chart'
import { buttonVariants } from '@/components/ui/button'
import { requireCreator } from '@/lib/dal/creators'
import {
  countActiveSubscribers,
  getDailyEarnings,
  getFunnel,
  getSalesSummary,
  getTopRecipes,
  listSales,
  type Period,
} from '@/lib/dal/sales'
import { formatPrice } from '@/lib/format'
import { setSaleEmailsAction } from './actions'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('sales'))('title') }
}

export default function SalesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Sales />
    </Suspense>
  )
}

const PERIOD_ORDER: Period[] = ['today', 'week', 'month', 'all']
const LATEST = 50

/** The creator's sales dashboard (spec: "Creator sales dashboard"; DECISIONS D28). */
async function Sales() {
  const { creator } = await requireCreator('/studio/sales')
  const [t, format, locale, summary, subscribers, sales, top, funnel] = await Promise.all([
    getTranslations('sales'),
    getFormatter(),
    getLocale(),
    getSalesSummary(creator),
    countActiveSubscribers(creator),
    listSales(creator, LATEST),
    getTopRecipes(creator, 5),
    getFunnel(creator),
  ])
  const main = summary[0]
  const chart = main ? await getDailyEarnings(creator, main.currency) : []
  const actions = (
    <div className="flex flex-wrap gap-2">
      <Link href="/studio/codes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        {t('codes')}
      </Link>
      <Link href="/studio/reviews" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        {t('reviews')}
      </Link>
      {main && (
        <a href="/studio/sales/export" download className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {t('export')}
        </a>
      )}
    </div>
  )

  return (
    <StudioPage wide>
      <PageHeader title={t('title')} />
      {actions}
      <form action={setSaleEmailsAction} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <input type="hidden" name="on" value={String(!creator.notifyOnSale)} />
        <span className="text-muted-foreground">{t(creator.notifyOnSale ? 'saleEmailsOn' : 'saleEmailsOff')}</span>
        <button type="submit" className="min-h-11 font-medium text-primary underline underline-offset-4">
          {t(creator.notifyOnSale ? 'saleEmailsTurnOff' : 'saleEmailsTurnOn')}
        </button>
      </form>
      {!main ? (
        <EmptyState title={t('emptyTitle')} body={t('emptyBody')} />
      ) : (
        <>
          {summary.map((row) => (
            <section key={row.currency} aria-label={t('totals', { currency: row.currency.toUpperCase() })}>
              <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {PERIOD_ORDER.map((period) => (
                  <li
                    key={period}
                    className="flex flex-col gap-1 rounded-xl bg-card p-4 shadow-card"
                    data-testid={`sales-${period}`}
                  >
                    <p className="text-xs font-medium text-muted-foreground">{t(`period.${period}`)}</p>
                    <p className="text-2xl font-semibold tabular-nums">
                      {formatPrice(row[period].earnings, row.currency, locale)}
                    </p>
                    <p className="text-xs text-muted-foreground">{t('earned')}</p>
                    <p className="text-sm tabular-nums">
                      {t('salesGross', {
                        count: row[period].sales,
                        gross: formatPrice(row[period].gross, row.currency, locale),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-sm">{t('subscribers', { count: subscribers })}</p>

          <section className="rounded-xl bg-card p-4 shadow-card">
            <EarningsChart points={chart} currency={main.currency} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="flex flex-col gap-3" aria-labelledby="funnel-heading">
              <h2 id="funnel-heading" className="text-xl">
                {t('funnel')}
              </h2>
              <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card">
                {funnel.map((p) => (
                  <li key={p.id} className="flex flex-col gap-1 p-4">
                    <p className="font-medium">{p.title}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {t('funnelRow', { views: p.views, checkouts: p.checkouts, sales: p.sales })}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">{t('funnelHint')}</p>
            </section>
            <section className="flex flex-col gap-3" aria-labelledby="top-heading">
              <h2 id="top-heading" className="text-xl">
                {t('topRecipes')}
              </h2>
              {top.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('noOpens')}</p>
              ) : (
                <ol className="flex flex-col divide-y rounded-xl bg-card shadow-card">
                  {top.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 p-4">
                      <span className="min-w-0 truncate">{r.title}</span>
                      <span className="text-sm whitespace-nowrap text-muted-foreground">
                        {t('buyersOpened', { count: r.buyers })}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <section className="flex flex-col gap-3" aria-labelledby="latest-heading">
            <h2 id="latest-heading" className="text-xl">
              {t('latest', { count: LATEST })}
            </h2>
            <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card" data-testid="sales-list">
              {sales.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 font-medium [overflow-wrap:anywhere]">
                      {s.productTitle ?? t('deletedProduct')}
                    </p>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[
                      s.paidAt && format.dateTime(s.paidAt, { dateStyle: 'medium', timeStyle: 'short' }),
                      s.buyerCountry,
                      s.discountCode,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums sm:grid-cols-5">
                    <Money label={t('total')} cents={s.amountTotal} currency={s.currency} locale={locale} />
                    <Money label={t('tax')} cents={s.amountTax} currency={s.currency} locale={locale} />
                    <Money label={t('platformFee')} cents={s.platformFee} currency={s.currency} locale={locale} />
                    <Money label={t('stripeFee')} cents={s.stripeFee} currency={s.currency} locale={locale} />
                    <Money label={t('earnings')} cents={s.earnings} currency={s.currency} locale={locale} strong />
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </StudioPage>
  )
}

function Money({
  label,
  cents,
  currency,
  locale,
  strong,
}: {
  label: string
  cents: number
  currency: string
  locale: string
  strong?: boolean
}) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={strong ? 'font-semibold' : undefined}>{formatPrice(cents, currency, locale)}</dd>
    </div>
  )
}

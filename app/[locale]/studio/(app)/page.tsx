import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { StudioPage, PageHeader } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { ShareLink } from '@/components/share-link'
import { buttonVariants } from '@/components/ui/button'
import { APP_DOMAIN } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'
import { getSalesSummary, PERIODS } from '@/lib/dal/sales'
import { formatPrice } from '@/lib/format'
import { storefrontUrl } from '@/lib/links'
import { createRecipeAction } from '../actions'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('studio'))('title') }
}

export default function StudioHomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudioHome />
    </Suspense>
  )
}

/** Link, payout setup until Stripe can pay the creator, sales for today, 7 and 30 days (D28). */
async function StudioHome() {
  const { creator } = await requireCreator('/studio')
  const locale = await getLocale()
  const [t, tSales, summary] = await Promise.all([
    getTranslations('studio'),
    getTranslations('sales'),
    getSalesSummary(creator),
  ])
  const main = summary[0]
  return (
    <StudioPage>
      <PageHeader title={t('title')} action={<SignOutButton />} />
      <section className="rounded-xl bg-card p-6 shadow-card">
        <p className="text-sm text-muted-foreground">{t('yourLink')}</p>
        <p className="mt-1 text-lg font-semibold break-all" data-testid="creator-link">
          {APP_DOMAIN}/@{creator.handle}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t('linkHint')}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <ShareLink url={storefrontUrl(creator.handle)} title={creator.displayName} />
          <Link href={`/@${creator.handle}`} className={buttonVariants({ variant: 'ghost' })}>
            {t('viewStorefront')}
          </Link>
        </div>
      </section>
      {creator.payoutStatus !== 'ready' && (
        <section className="flex flex-col gap-3 rounded-xl border-2 border-primary/30 bg-card p-6 shadow-card">
          <h2 className="text-xl">{creator.payoutStatus === 'none' ? t('payoutsCta') : t('payoutsFinish')}</h2>
          <p className="text-muted-foreground">
            {creator.payoutStatus === 'in_review' ? t('payoutsReview') : t('payoutsSetupBody')}
          </p>
          <Link href="/studio/payouts" className={`${buttonVariants({ size: 'lg' })} self-start`}>
            {creator.payoutStatus === 'none' ? t('payoutsCta') : t('payoutsFinish')}
          </Link>
        </section>
      )}
      {main && (
        <section className="flex flex-col gap-3" aria-labelledby="sales-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="sales-heading" className="text-xl">
              {tSales('title')}
            </h2>
            <Link href="/studio/sales" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              {t('allSales')}
            </Link>
          </div>
          <ul className="grid grid-cols-3 gap-3">
            {(Object.keys(PERIODS) as Array<keyof typeof PERIODS>).map((period) => (
              <li key={period} className="flex flex-col gap-0.5 rounded-xl bg-card p-3 shadow-card">
                <p className="text-xs font-medium text-muted-foreground">{tSales(`period.${period}`)}</p>
                <p className="text-lg font-semibold tabular-nums">
                  {formatPrice(main[period].earnings, main.currency, locale)}
                </p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {tSales('salesGross', {
                    count: main[period].sales,
                    gross: formatPrice(main[period].gross, main.currency, locale),
                  })}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="text-xl">{t('quickActions')}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <form action={createRecipeAction}>
            <button type="submit" className={`${buttonVariants({ size: 'lg' })} w-full`}>
              {t('newRecipe')}
            </button>
          </form>
          <Link href="/studio/products/new" className={`${buttonVariants({ variant: 'outline', size: 'lg' })} w-full`}>
            {t('newProduct')}
          </Link>
          <Link href="/studio/codes" className={`${buttonVariants({ variant: 'outline', size: 'lg' })} w-full`}>
            {t('newCode')}
          </Link>
        </div>
      </section>
    </StudioPage>
  )
}

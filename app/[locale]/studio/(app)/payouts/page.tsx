import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { CircleAlert, CircleCheck, Clock } from 'lucide-react'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'
import { PAYOUT_COUNTRIES } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'
import { getPayoutState } from '@/lib/dal/payouts'
import { cn } from '@/lib/utils'
import { checkPayoutsAction, openDashboardAction, startPayoutsAction } from './actions'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('payouts'))('title') }
}

export default function PayoutsPage({ searchParams }: PageProps<'/[locale]/studio/payouts'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payouts searchParams={searchParams} />
    </Suspense>
  )
}

const ERRORS = new Set(['stripe', 'rateLimited', 'countryInvalid'])

async function Payouts({ searchParams }: Pick<PageProps<'/[locale]/studio/payouts'>, 'searchParams'>) {
  const { creator } = await requireCreator('/studio/payouts')
  const [state, params, t, tErrors, locale] = await Promise.all([
    getPayoutState(creator),
    searchParams,
    getTranslations('payouts'),
    getTranslations('errors'),
    getLocale(),
  ])
  const status = state?.status ?? 'none'
  const error = typeof params.error === 'string' && ERRORS.has(params.error) ? params.error : null
  const button = (variant: 'default' | 'outline' = 'default') =>
    cn(buttonVariants({ variant, size: 'lg' }), 'w-full sm:w-auto')

  return (
    <StudioPage>
      <PageHeader title={t('title')} />
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          {tErrors(error === 'stripe' ? 'payoutsStripe' : error)}
        </p>
      )}

      <section
        className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card"
        data-testid="payout-status"
        data-status={status}
      >
        {status === 'none' && (
          <>
            <h2 className="text-xl">{t('noneTitle')}</h2>
            <p className="text-muted-foreground">{t('noneBody')}</p>
            <form action={startPayoutsAction} className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="country" className="text-sm font-medium">
                  {t('country')}
                </label>
                <CountrySelect locale={locale} defaultValue={state?.country ?? 'DE'} />
                <p id="country-hint" className="text-xs text-muted-foreground">
                  {t('countryHint')}
                </p>
              </div>
              <button type="submit" className={button()}>
                {t('start')}
              </button>
            </form>
          </>
        )}

        {status === 'action_required' && (
          <>
            <StatusLine icon={<CircleAlert className="text-warning" />} title={t('actionTitle')} />
            <p className="text-muted-foreground">{t('actionBody')}</p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <form action={startPayoutsAction}>
                <button type="submit" className={button()}>
                  {t('finish')}
                </button>
              </form>
              <form action={checkPayoutsAction}>
                <button type="submit" className={button('outline')}>
                  {t('check')}
                </button>
              </form>
            </div>
          </>
        )}

        {status === 'in_review' && (
          <>
            <StatusLine icon={<Clock className="text-muted-foreground" />} title={t('reviewTitle')} />
            <p className="text-muted-foreground">{t('reviewBody')}</p>
            <form action={checkPayoutsAction}>
              <button type="submit" className={button('outline')}>
                {t('check')}
              </button>
            </form>
          </>
        )}

        {status === 'ready' && (
          <>
            <StatusLine icon={<CircleCheck className="text-success" />} title={t('readyTitle')} />
            <p className="text-muted-foreground">{t('readyBody')}</p>
            <form action={openDashboardAction}>
              <button type="submit" className={button('outline')}>
                {t('dashboard')}
              </button>
            </form>
          </>
        )}

        {status === 'rejected' && (
          <>
            <StatusLine icon={<CircleAlert className="text-destructive" />} title={t('rejectedTitle')} />
            <p className="text-muted-foreground">{t('rejectedBody')}</p>
            <form action={openDashboardAction}>
              <button type="submit" className={button('outline')}>
                {t('dashboard')}
              </button>
            </form>
          </>
        )}
      </section>
      <p className="text-sm text-muted-foreground">{t('stripeNote')}</p>
    </StudioPage>
  )
}

function StatusLine({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-xl [&_svg]:size-6 [&_svg]:shrink-0">
      <span aria-hidden>{icon}</span>
      {title}
    </h2>
  )
}

function CountrySelect({ locale, defaultValue }: { locale: string; defaultValue: string }) {
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const options = PAYOUT_COUNTRIES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
    a.name.localeCompare(b.name, locale),
  )
  return (
    <select
      id="country"
      name="country"
      defaultValue={defaultValue}
      aria-describedby="country-hint"
      className="h-11 rounded-lg border border-input bg-card px-3 text-base"
    >
      {options.map((o) => (
        <option key={o.code} value={o.code}>
          {o.name}
        </option>
      ))}
    </select>
  )
}

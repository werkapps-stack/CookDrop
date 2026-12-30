import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { StudioPage, PageHeader } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { ShareLink } from '@/components/share-link'
import { buttonVariants } from '@/components/ui/button'
import { APP_DOMAIN } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'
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

/** Payout setup card until Stripe can pay the creator; sales stats arrive with orders (M4). */
async function StudioHome() {
  const { creator } = await requireCreator('/studio')
  const t = await getTranslations('studio')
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
          <Link href="/studio/profile" className={`${buttonVariants({ variant: 'outline', size: 'lg' })} w-full`}>
            {t('editProfile')}
          </Link>
        </div>
      </section>
    </StudioPage>
  )
}

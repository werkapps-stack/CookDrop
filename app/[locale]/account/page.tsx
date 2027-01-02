import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getFormatter, getTranslations } from 'next-intl/server'
import { LibraryHeader } from '@/app/[locale]/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { buttonVariants } from '@/components/ui/button'
import { APP_DOMAIN } from '@/lib/config'
import { getOwnCreator } from '@/lib/dal/creators'
import { listSubscriptions } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'
import { DeleteAccountRequest } from './delete-account-request'
import { ManageSubscription } from './manage-subscription'
import { LanguageSwitch } from '@/components/language-switch'
import { getLocaleChoice } from '@/lib/dal/locale'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('account'))('title') }
}

export default function AccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Account />
    </Suspense>
  )
}

async function Account() {
  const viewer = await requireViewer('/account')
  const [creator, subscriptions, choice, t, format] = await Promise.all([
    getOwnCreator(viewer),
    listSubscriptions(viewer.id),
    getLocaleChoice(viewer.id),
    getTranslations('account'),
    getFormatter(),
  ])
  return (
    <>
      <LibraryHeader>
        <SignOutButton />
      </LibraryHeader>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl">{t('title')}</h1>
          <p className="text-muted-foreground">{t('signedInAs', { email: viewer.email })}</p>
        </header>
        {subscriptions.length > 0 && (
          <section aria-labelledby="subscriptions" className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card">
            <h2 id="subscriptions" className="text-xl">
              {t('subscriptionsTitle')}
            </h2>
            <ul className="flex flex-col gap-5">
              {subscriptions.map((sub) => (
                <li key={sub.subscriptionId} className="flex flex-col gap-2">
                  <p className="font-medium">{sub.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {sub.status === 'active' && sub.periodEnd
                      ? t('paidUntil', { date: format.dateTime(sub.periodEnd, { dateStyle: 'long' }) })
                      : sub.status === 'past_due'
                        ? t('pastDue')
                        : t('ended')}
                  </p>
                  <ManageSubscription subscriptionId={sub.subscriptionId} title={sub.title} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="language" className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card">
          <h2 id="language" className="text-xl">
            {t('languageTitle')}
          </h2>
          <p className="text-muted-foreground">{t('languageBody')}</p>
          <div className="self-start">
            <LanguageSwitch withAuto current={choice ?? 'auto'} />
          </div>
        </section>
        <section aria-labelledby="your-data" className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card">
          <h2 id="your-data" className="text-xl">
            {t('dataTitle')}
          </h2>
          <p className="text-muted-foreground">{t('dataBody')}</p>
          {/* A plain link: the route answers with a file download. */}
          <a
            href="/account/export"
            download
            className={buttonVariants({ variant: 'outline', className: 'self-start' })}
          >
            {t('dataDownload')}
          </a>
        </section>
        <section aria-labelledby="delete-account" className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card">
          <h2 id="delete-account" className="text-xl">
            {t('deleteTitle')}
          </h2>
          <p className="text-muted-foreground">
            {creator ? t('deleteCreator', { url: `${APP_DOMAIN}/@${creator.handle}` }) : t('deleteBuyer')}
          </p>
          <DeleteAccountRequest />
        </section>
      </main>
    </>
  )
}

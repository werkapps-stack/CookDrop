import type { ReactNode } from 'react'
import { getFormatter, getTranslations } from 'next-intl/server'
import { LanguageSwitch } from '@/components/language-switch'
import { SignOutButton } from '@/components/sign-out-button'
import { buttonVariants } from '@/components/ui/button'
import { APP_DOMAIN } from '@/lib/config'
import { getOwnCreator } from '@/lib/dal/creators'
import { listSubscriptions } from '@/lib/dal/library'
import { getLocaleChoice } from '@/lib/dal/locale'
import type { Viewer } from '@/lib/dal/viewer'
import { DeleteAccountRequest } from './delete-account-request'
import { ManageSubscription } from './manage-subscription'

/**
 * The account page's content, shared by `/account` (buyers, under the buyer nav) and
 * `/studio/account` (creators, in the studio's side nav).
 */
export async function AccountSections({ viewer, afterHeader }: { viewer: Viewer; afterHeader?: ReactNode }) {
  const [creator, subscriptions, choice, t, format] = await Promise.all([
    getOwnCreator(viewer),
    listSubscriptions(viewer.id),
    getLocaleChoice(viewer.id),
    getTranslations('account'),
    getFormatter(),
  ])
  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-2xl">{t('title')}</h1>
          <p className="break-all text-muted-foreground">{t('signedInAs', { email: viewer.email })}</p>
        </div>
        <SignOutButton />
      </header>
      {afterHeader}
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
        <a href="/account/export" download className={buttonVariants({ variant: 'outline', className: 'self-start' })}>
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
    </>
  )
}

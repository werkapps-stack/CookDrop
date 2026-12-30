import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PageSkeleton, SiteHeader } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { APP_DOMAIN } from '@/lib/config'
import { getOwnCreator } from '@/lib/dal/creators'
import { requireViewer } from '@/lib/dal/viewer'
import { DeleteAccountRequest } from './delete-account-request'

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
  const creator = await getOwnCreator(viewer)
  const t = await getTranslations('account')
  return (
    <>
      <SiteHeader>
        <SignOutButton />
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl">{t('title')}</h1>
          <p className="text-muted-foreground">{t('signedInAs', { email: viewer.email })}</p>
        </header>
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

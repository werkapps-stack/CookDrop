import { Suspense } from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { LibraryHeader } from '@/app/[locale]/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { getOwnCreator } from '@/lib/dal/creators'
import { requireViewer } from '@/lib/dal/viewer'
import { AccountSections } from './account-sections'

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

/** Buyers' account page. A creator's account lives in the studio, next to Profile. */
async function Account() {
  const viewer = await requireViewer('/account')
  if (await getOwnCreator(viewer)) redirect('/studio/account')
  return (
    <>
      <LibraryHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-12">
        <AccountSections viewer={viewer} />
      </main>
    </>
  )
}

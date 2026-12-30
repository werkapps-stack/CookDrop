import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { PageSkeleton, SiteHeader } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { buttonVariants } from '@/components/ui/button'
import { requireViewer } from '@/lib/dal/viewer'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('library'))('title') }
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Library />
    </Suspense>
  )
}

/** M1 placeholder: owned cookbooks arrive in M4. */
async function Library() {
  await requireViewer('/library')
  const [t, tCommon] = await Promise.all([getTranslations('library'), getTranslations('common')])
  return (
    <>
      <SiteHeader>
        <Link href="/account" className={buttonVariants({ variant: 'ghost' })}>
          {tCommon('account')}
        </Link>
        <SignOutButton />
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-12">
        <h1 className="text-2xl">{t('title')}</h1>
        <section className="rounded-xl bg-card p-8 text-center shadow-card">
          <h2 className="text-xl">{t('emptyTitle')}</h2>
          <p className="mt-2 text-muted-foreground">{t('emptyBody')}</p>
        </section>
      </main>
    </>
  )
}

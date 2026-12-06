import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { APP_DOMAIN } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('studio'))('title') }
}

export default function StudioPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Studio />
    </Suspense>
  )
}

/** M1 placeholder: the setup checklist and stats arrive in later milestones. */
async function Studio() {
  const { creator } = await requireCreator('/studio')
  const t = await getTranslations('studio')
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl">{t('title')}</h1>
        <SignOutButton />
      </header>
      <section className="rounded-xl bg-card p-6 shadow-card">
        <p className="text-sm text-muted-foreground">{t('yourLink')}</p>
        <p className="mt-1 text-lg font-semibold break-all" data-testid="creator-link">
          {APP_DOMAIN}/@{creator.handle}
        </p>
      </section>
    </main>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
import { homePath } from '@/lib/dal/home'
import { getViewer } from '@/lib/dal/viewer'
import { safePath } from '@/lib/safe-path'
import { LoginForm } from './login-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('login'))('title') }
}

export default async function LoginPage({ searchParams }: PageProps<'/[locale]/login'>) {
  const t = await getTranslations('login')
  return (
    <NarrowPage title={t('title')} subtitle={t('subtitle')}>
      <Suspense>
        <LoginFormWithNext searchParams={searchParams} />
      </Suspense>
    </NarrowPage>
  )
}

async function LoginFormWithNext({ searchParams }: Pick<PageProps<'/[locale]/login'>, 'searchParams'>) {
  const { next } = await searchParams
  // Already signed in: straight to where they were going, or their home.
  const viewer = await getViewer()
  if (viewer) redirect(safePath(next, await homePath(viewer.id)))
  return <LoginForm next={typeof next === 'string' ? next : undefined} />
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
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
  return <LoginForm next={typeof next === 'string' ? next : undefined} />
}

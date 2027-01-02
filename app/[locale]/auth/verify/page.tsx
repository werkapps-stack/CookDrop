import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
import { VerifyForm } from './verify-form'

/** Landing page of the magic link. Signing in needs a tap, so link scanners can't use up the token. */
export default async function VerifyPage({ searchParams }: PageProps<'/[locale]/auth/verify'>) {
  const t = await getTranslations('verify')
  return (
    <NarrowPage title={t('title')} subtitle={t('body')}>
      <Suspense>
        <VerifyFormWithParams searchParams={searchParams} />
      </Suspense>
    </NarrowPage>
  )
}

async function VerifyFormWithParams({ searchParams }: Pick<PageProps<'/[locale]/auth/verify'>, 'searchParams'>) {
  const { token, next } = await searchParams
  return (
    <VerifyForm token={typeof token === 'string' ? token : ''} next={typeof next === 'string' ? next : undefined} />
  )
}

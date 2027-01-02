import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
import { ConfirmDeletion } from './confirm-deletion'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('account'))('confirmTitle') }
}

/** Landing page of the emailed link. Deleting needs a tap, so link scanners can't trigger it. */
export default async function DeleteAccountPage({ searchParams }: PageProps<'/[locale]/account/delete'>) {
  const t = await getTranslations('account')
  return (
    <NarrowPage title={t('confirmTitle')} subtitle={t('confirmBody')}>
      <Suspense>
        <ConfirmWithToken searchParams={searchParams} />
      </Suspense>
    </NarrowPage>
  )
}

async function ConfirmWithToken({ searchParams }: Pick<PageProps<'/[locale]/account/delete'>, 'searchParams'>) {
  const { token } = await searchParams
  return <ConfirmDeletion token={typeof token === 'string' ? token : ''} />
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
import { contentPath } from '@/lib/schemas/report'
import { ReportForm } from './report-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('report'))('title'), robots: { index: false } }
}

export default async function ReportPage({ searchParams }: PageProps<'/[locale]/report'>) {
  const t = await getTranslations('report')
  return (
    <NarrowPage title={t('title')} subtitle={t('subtitle')}>
      <Suspense>
        <ReportFormFor searchParams={searchParams} />
      </Suspense>
    </NarrowPage>
  )
}

/** `?path=/@handle/slug` pre-fills the page being reported (the "Report this content" links). */
async function ReportFormFor({ searchParams }: Pick<PageProps<'/[locale]/report'>, 'searchParams'>) {
  const { path } = await searchParams
  return <ReportForm path={(typeof path === 'string' && contentPath(path)) || ''} />
}

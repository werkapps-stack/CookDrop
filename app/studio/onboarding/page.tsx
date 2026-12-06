import { Suspense } from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { NarrowPage, PageSkeleton } from '@/components/page-shell'
import { APP_DOMAIN } from '@/lib/config'
import { getOwnCreator } from '@/lib/dal/creators'
import { requireViewer } from '@/lib/dal/viewer'
import { ClaimHandleForm } from './claim-handle-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('onboarding'))('title') }
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Onboarding />
    </Suspense>
  )
}

async function Onboarding() {
  const viewer = await requireViewer('/studio/onboarding')
  if (await getOwnCreator(viewer)) redirect('/studio')
  const t = await getTranslations('onboarding')
  return (
    <NarrowPage title={t('title')} subtitle={t('subtitle')}>
      <ClaimHandleForm domain={APP_DOMAIN} />
    </NarrowPage>
  )
}

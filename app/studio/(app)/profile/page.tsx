import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { requireCreator } from '@/lib/dal/creators'
import { getOwnProfile } from '@/lib/dal/profile'
import { ProfileEditor } from './profile-editor'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('profile'))('title') }
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Profile />
    </Suspense>
  )
}

async function Profile() {
  const { creator } = await requireCreator('/studio/profile')
  const [t, profile] = await Promise.all([getTranslations('profile'), getOwnProfile(creator)])
  if (!profile) notFound()
  const { socials } = profile
  return (
    <StudioPage wide>
      <PageHeader title={t('title')} />
      <ProfileEditor
        initial={{
          ...profile,
          bio: profile.bio ?? '',
          socials: {
            instagram: socials.instagram ?? '',
            tiktok: socials.tiktok ?? '',
            youtube: socials.youtube ?? '',
            website: socials.website ?? '',
          },
        }}
      />
    </StudioPage>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'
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
  const [t, tCommon, profile] = await Promise.all([
    getTranslations('profile'),
    getTranslations('common'),
    getOwnProfile(creator),
  ])
  if (!profile) notFound()
  const { socials } = profile
  return (
    <StudioPage wide>
      <PageHeader
        title={t('title')}
        action={
          <Link href="/account" className={buttonVariants({ variant: 'ghost' })}>
            {tCommon('account')}
          </Link>
        }
      />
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

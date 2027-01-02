import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { NarrowPage } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('account'))('deletedTitle') }
}

export default async function AccountDeletedPage() {
  const t = await getTranslations()
  return (
    <NarrowPage title={t('account.deletedTitle')} subtitle={t('account.deletedBody')}>
      <Link href="/" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
        {t('common.home')}
      </Link>
    </NarrowPage>
  )
}

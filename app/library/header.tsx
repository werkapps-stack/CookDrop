import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { SiteHeader } from '@/components/page-shell'
import { SignOutButton } from '@/components/sign-out-button'
import { buttonVariants } from '@/components/ui/button'

/** Header of every buyer page: library, one cookbook, a recipe. */
export async function LibraryHeader() {
  const t = await getTranslations()
  return (
    <SiteHeader>
      <Link href="/library" className={buttonVariants({ variant: 'ghost' })}>
        {t('library.nav')}
      </Link>
      <Link href="/account" className={buttonVariants({ variant: 'ghost' })}>
        {t('common.account')}
      </Link>
      <SignOutButton />
    </SiteHeader>
  )
}

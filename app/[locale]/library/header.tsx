import { Suspense, type ReactNode } from 'react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { LayoutDashboard } from 'lucide-react'
import { SiteHeader } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'
import { getOwnCreator } from '@/lib/dal/creators'
import { getViewer } from '@/lib/dal/viewer'
import { BuyerNav } from './buyer-nav'

/**
 * Header of every buyer page. The nav (spec: Library, Search, Shopping list, Account) is a bottom
 * bar on phones and sits in the header from 768 px; pages leave room for it with `pb-24 md:pb-12`.
 * Creators also get a way back to their studio.
 */
export function LibraryHeader({ children }: { children?: ReactNode }) {
  return (
    <SiteHeader>
      <BuyerNav />
      <Suspense>
        <StudioShortcut />
      </Suspense>
      {children}
    </SiteHeader>
  )
}

async function StudioShortcut() {
  const viewer = await getViewer()
  if (!viewer || !(await getOwnCreator(viewer))) return null
  const t = await getTranslations('buyerNav')
  return (
    <Link href="/studio" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
      <LayoutDashboard aria-hidden />
      {t('studio')}
    </Link>
  )
}

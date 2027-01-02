import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { BookMarked, ChevronRight, Shield, Star, Tag, UserRound, Wallet } from 'lucide-react'
import { AccountSections } from '@/app/[locale]/account/account-sections'
import { StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { requireCreator } from '@/lib/dal/creators'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('account'))('title') }
}

export default function StudioAccountPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudioAccount />
    </Suspense>
  )
}

/**
 * A creator's account, inside the studio. On phones the bottom bar has room for five tabs, so
 * this page also lists the rest of the studio (desktop has them in the side nav).
 */
async function StudioAccount() {
  const { viewer } = await requireCreator('/studio/account')
  const t = await getTranslations('studio')
  const links = [
    { href: '/studio/profile', label: t('nav.profile'), icon: UserRound },
    { href: '/studio/payouts', label: t('nav.payouts'), icon: Wallet },
    { href: '/studio/codes', label: t('nav.codes'), icon: Tag },
    { href: '/studio/reviews', label: t('nav.reviews'), icon: Star },
    { href: '/library', label: t('nav.library'), icon: BookMarked },
    ...(viewer.role === 'admin' ? [{ href: '/admin', label: t('nav.admin'), icon: Shield }] : []),
  ]
  return (
    <StudioPage>
      <AccountSections
        viewer={viewer}
        afterHeader={
          <nav aria-label={t('more')} className="rounded-xl bg-card shadow-card lg:hidden">
            <ul className="divide-y">
              {links.map(({ href, label, icon: Icon }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="flex min-h-14 items-center gap-3 px-5 font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <Icon aria-hidden className="size-5 text-muted-foreground" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        }
      />
    </StudioPage>
  )
}

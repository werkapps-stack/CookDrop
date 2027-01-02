'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  BookMarked,
  BookOpen,
  ChartLine,
  CircleUserRound,
  House,
  Package,
  Shield,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'

type Item = {
  href: string
  key: 'home' | 'recipes' | 'products' | 'sales' | 'payouts' | 'profile' | 'account' | 'library' | 'admin'
  icon: LucideIcon
  /** Only in the side nav: on phones these are listed on the Account page. */
  wideOnly?: boolean
  /** On phones, the Account tab stays lit on the pages it lists. */
  alsoOnPhone?: string[]
}

const main: Item[] = [
  { href: '/studio', key: 'home', icon: House },
  { href: '/studio/recipes', key: 'recipes', icon: BookOpen },
  { href: '/studio/products', key: 'products', icon: Package },
  { href: '/studio/sales', key: 'sales', icon: ChartLine },
  { href: '/studio/payouts', key: 'payouts', icon: Wallet, wideOnly: true },
  { href: '/studio/profile', key: 'profile', icon: UserRound, wideOnly: true },
  {
    href: '/studio/account',
    key: 'account',
    icon: CircleUserRound,
    alsoOnPhone: ['/studio/profile', '/studio/payouts', '/studio/codes', '/studio/reviews'],
  },
]

const itemClass = cn(
  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm lg:hover:bg-muted/60',
  'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
  'aria-[current=page]:text-primary lg:aria-[current=page]:bg-muted',
)

/** Spec: bottom nav on mobile (5 tabs), side nav from 1024 px with everything. */
export function StudioNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname()
  const isActive = (href: string) =>
    href === '/studio' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
  return <StudioNavLinks isActive={isActive} pathname={pathname} isAdmin={isAdmin} />
}

/** Without an active item: the prerendered fallback while the path streams in. */
export function StudioNavLinks({
  isActive = () => false,
  pathname = '',
  isAdmin = false,
}: {
  isActive?: (href: string) => boolean
  pathname?: string
  isAdmin?: boolean
}) {
  const t = useTranslations('studio.nav')
  const extra: Item[] = [
    { href: '/library', key: 'library', icon: BookMarked },
    ...(isAdmin ? [{ href: '/admin', key: 'admin', icon: Shield } as const] : []),
  ]

  return (
    <nav
      aria-label="Studio"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-t-0 lg:border-r lg:pb-4"
    >
      <Link
        href="/studio"
        className="mx-3 my-3 hidden rounded-md px-3 py-3 text-[22px] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
      >
        <Logo />
      </Link>
      <ul className="grid grid-cols-5 lg:flex lg:flex-col lg:gap-1 lg:px-3">
        {main.map(({ href, key, icon: Icon, wideOnly, alsoOnPhone }) => (
          <li key={href} className={cn(wideOnly && 'hidden lg:block')}>
            <Link
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                itemClass,
                alsoOnPhone?.some((p) => pathname.startsWith(p)) && 'max-lg:text-primary',
                key === 'account' && 'lg:mt-4',
              )}
            >
              <Icon aria-hidden className="size-5" />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
      <ul className="mt-auto hidden flex-col gap-1 border-t px-3 pt-3 lg:flex">
        {extra.map(({ href, key, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className={itemClass}>
              <Icon aria-hidden className="size-5" />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

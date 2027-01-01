'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { BookOpen, ChartLine, House, Package, UserRound, Wallet } from 'lucide-react'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'

const items = [
  { href: '/studio', key: 'home', icon: House },
  { href: '/studio/recipes', key: 'recipes', icon: BookOpen },
  { href: '/studio/products', key: 'products', icon: Package },
  { href: '/studio/sales', key: 'sales', icon: ChartLine },
  { href: '/studio/payouts', key: 'payouts', icon: Wallet },
  { href: '/studio/profile', key: 'profile', icon: UserRound },
] as const

/** Spec: bottom nav on mobile, side nav from 1024 px. */
export function StudioNav() {
  const pathname = usePathname()
  return <StudioNavLinks isActive={(href) => (href === '/studio' ? pathname === href : pathname.startsWith(href))} />
}

/** Without an active item: the prerendered fallback while the path streams in. */
export function StudioNavLinks({ isActive = () => false }: { isActive?: (href: string) => boolean }) {
  const t = useTranslations('studio.nav')

  return (
    <nav
      aria-label="Studio"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:border-t-0 lg:border-r lg:pb-0"
    >
      <Link
        href="/studio"
        className="mx-3 my-3 hidden rounded-md px-3 py-3 text-[22px] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
      >
        <Logo />
      </Link>
      <ul className="grid grid-cols-6 lg:flex lg:flex-col lg:gap-1 lg:px-3">
        {items.map(({ href, key, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm',
                'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                'aria-[current=page]:text-primary lg:aria-[current=page]:bg-muted',
              )}
            >
              <Icon aria-hidden className="size-5" />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

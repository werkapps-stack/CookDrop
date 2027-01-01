'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { BookOpen, ListChecks, Search, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const items = [
  { href: '/library', key: 'library', icon: BookOpen },
  { href: '/search', key: 'search', icon: Search },
  { href: '/shopping-list', key: 'shoppingList', icon: ListChecks },
  { href: '/account', key: 'account', icon: UserRound },
] as const

export function BuyerNav() {
  const t = useTranslations('buyerNav')
  const pathname = usePathname()
  return (
    <nav
      aria-label={t('label')}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:bg-transparent md:pb-0"
    >
      <ul className="grid grid-cols-4 md:flex md:gap-1">
        {items.map(({ href, key, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={pathname.startsWith(href) ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground',
                'md:min-h-11 md:flex-row md:gap-2 md:rounded-full md:px-4 md:text-sm md:hover:bg-muted',
                'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                'aria-[current=page]:text-primary md:aria-[current=page]:bg-muted',
              )}
            >
              <Icon aria-hidden className="size-5 md:size-4" />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

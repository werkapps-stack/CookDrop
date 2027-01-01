import type { ReactNode } from 'react'
import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { SiteHeader } from '@/components/page-shell'
import { formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'

const SECTIONS = [
  { key: 'overview', href: '/admin' },
  { key: 'orders', href: '/admin/orders' },
  { key: 'creators', href: '/admin/creators' },
  { key: 'reports', href: '/admin/reports' },
] as const

const linkStyle =
  'rounded-md px-2 py-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

/** Header, section links and the page column. Each page checks `requireAdmin()` itself (D12). */
export async function AdminShell({
  current,
  title,
  children,
}: {
  current: (typeof SECTIONS)[number]['key']
  title: string
  children: ReactNode
}) {
  const t = await getTranslations('admin')
  return (
    <>
      <SiteHeader />
      <nav aria-label={t('nav')} className="mx-auto flex w-full max-w-5xl flex-wrap gap-x-1 border-b px-3">
        {SECTIONS.map((s) => (
          <Link
            key={s.key}
            href={s.href}
            aria-current={s.key === current ? 'page' : undefined}
            className={cn(linkStyle, s.key === current ? 'font-medium text-foreground' : 'text-muted-foreground')}
          >
            {t(`${s.key}.title`)}
          </Link>
        ))}
      </nav>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 pt-6 pb-12">
        <h1 className="text-2xl">{title}</h1>
        {children}
      </main>
    </>
  )
}

export const statusStyle: Record<string, string> = {
  paid: 'bg-success/10 text-success',
  pending: 'bg-muted text-muted-foreground',
  failed: 'bg-muted text-muted-foreground',
  partially_refunded: 'bg-muted text-foreground',
  refunded: 'bg-muted text-foreground',
  disputed: 'bg-destructive/10 text-destructive',
  dispute_lost: 'bg-destructive/10 text-destructive',
}

export async function StatusBadge({ status }: { status: string }) {
  const t = await getTranslations('admin.status')
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', statusStyle[status])}>
      {t(status)}
    </span>
  )
}

type OrderRow = {
  id: string
  createdAt: Date
  status: string
  amountTotal: number
  currency: string
  buyerCountry: string | null
  productTitle: string | null
  handle: string | null
  buyerEmail: string | null
}

/** Orders as a list of cards: readable at 375 px, no table to scroll sideways. */
export async function OrderList({ orders }: { orders: OrderRow[] }) {
  const [t, format] = await Promise.all([getTranslations('admin.orders'), getFormatter()])
  if (orders.length === 0) return <p className="text-muted-foreground">{t('none')}</p>
  return (
    <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card">
      {orders.map((o) => (
        <li key={o.id}>
          <Link
            href={`/admin/orders/${o.id}`}
            className="flex flex-col gap-1 p-4 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:flex-row sm:items-center sm:gap-4"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{o.productTitle ?? t('deletedProduct')}</span>
              <span className="truncate text-sm text-muted-foreground">
                {[o.handle && `@${o.handle}`, o.buyerEmail ?? t('deletedBuyer'), o.buyerCountry]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="flex items-center gap-3 text-sm">
              <span className="text-muted-foreground">
                {format.dateTime(o.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
              <span className="tabular-nums">{formatPrice(o.amountTotal, o.currency)}</span>
              <StatusBadge status={o.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { listOrders, ORDER_PAGE_SIZE } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { ORDER_STATUSES, orderFiltersSchema } from '@/lib/schemas/admin'
import { AdminShell, OrderList } from '../admin-shell'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.orders'))('title'), robots: { index: false } }
}

export default function AdminOrdersPage({ searchParams }: PageProps<'/[locale]/admin/orders'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  )
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** The latest orders; a plain GET form filters them, so it works without JavaScript. */
async function Orders({ searchParams }: Pick<PageProps<'/[locale]/admin/orders'>, 'searchParams'>) {
  const admin = await requireAdmin()
  const params = await searchParams
  const filters = orderFiltersSchema.parse({ status: first(params.status), q: first(params.q) })
  const [list, t, tStatus] = await Promise.all([
    listOrders(admin, filters),
    getTranslations('admin.orders'),
    getTranslations('orderStatus'),
  ])
  return (
    <AdminShell current="orders" title={t('title')}>
      <form role="search" className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="q">{t('search')}</Label>
          <Input id="q" name="q" type="search" defaultValue={filters.q} placeholder={t('searchHint')} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="status">{t('status')}</Label>
          <select
            id="status"
            name="status"
            defaultValue={filters.status ?? ''}
            className="h-11 rounded-lg border border-input bg-card px-3 text-base focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <option value="">{t('anyStatus')}</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {tStatus(s)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">{t('filter')}</Button>
      </form>
      <OrderList orders={list} />
      {list.length === ORDER_PAGE_SIZE && (
        <p className="text-sm text-muted-foreground">{t('limited', { count: ORDER_PAGE_SIZE })}</p>
      )}
    </AdminShell>
  )
}

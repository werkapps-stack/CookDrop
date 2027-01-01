import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { Button } from '@/components/ui/button'
import { listCreators } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { cn } from '@/lib/utils'
import { updateCreatorStatus } from '../actions'
import { AdminShell } from '../admin-shell'
import { FeeForm } from './fee-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.creators'))('title'), robots: { index: false } }
}

export default function AdminCreatorsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Creators />
    </Suspense>
  )
}

async function Creators() {
  const admin = await requireAdmin()
  const [list, t, format] = await Promise.all([listCreators(admin), getTranslations('admin.creators'), getFormatter()])
  return (
    <AdminShell current="creators" title={t('title')}>
      {list.length === 0 && <p className="text-muted-foreground">{t('none')}</p>}
      <ul className="flex flex-col gap-4">
        {list.map((c) => {
          const suspended = c.status === 'suspended'
          return (
            <li key={c.id} className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {c.displayName}{' '}
                    <Link href={`/@${c.handle}`} className="text-primary underline-offset-4 hover:underline">
                      @{c.handle}
                    </Link>
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{c.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {t('facts', {
                      since: format.dateTime(c.createdAt, { dateStyle: 'medium' }),
                      sales: c.sales,
                      payouts: c.payoutStatus,
                    })}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-xs font-medium',
                    suspended ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success',
                  )}
                >
                  {t(c.status)}
                </span>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <FeeForm creatorId={c.id} feePercent={c.feeBps / 100} />
                <form action={updateCreatorStatus}>
                  <input type="hidden" name="creatorId" value={c.id} />
                  <input type="hidden" name="status" value={suspended ? 'active' : 'suspended'} />
                  <Button type="submit" variant={suspended ? 'outline' : 'destructive'}>
                    {suspended ? t('reactivate') : t('suspend')}
                  </Button>
                </form>
              </div>
            </li>
          )
        })}
      </ul>
    </AdminShell>
  )
}

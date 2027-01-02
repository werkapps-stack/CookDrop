import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { Button } from '@/components/ui/button'
import { listReports } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { cn } from '@/lib/utils'
import { updateReport } from '../actions'
import { AdminShell } from '../admin-shell'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.reports'))('title'), robots: { index: false } }
}

export default function AdminReportsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reports />
    </Suspense>
  )
}

/**
 * "Report this content" notices (D27): open ones first. Act on the content (suspend the creator in
 * Creators, or ask them to remove it), answer the reporter by email, then close the report here.
 */
async function Reports() {
  const admin = await requireAdmin()
  const [list, t, format] = await Promise.all([listReports(admin), getTranslations('admin.reports'), getFormatter()])
  return (
    <AdminShell current="reports" title={t('title')}>
      <p className="text-muted-foreground">{t('howTo')}</p>
      {list.length === 0 && <p className="text-muted-foreground">{t('none')}</p>}
      <ul className="flex flex-col gap-4">
        {list.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 rounded-xl bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={r.path} className="font-medium break-all text-primary underline-offset-4 hover:underline">
                {r.path}
              </Link>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-medium',
                  r.status === 'open' ? 'bg-destructive/10 text-destructive' : 'bg-muted text-muted-foreground',
                )}
              >
                {t(`status.${r.status}`)}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {t(`reasons.${r.reason}`)} · {format.dateTime(r.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
              {r.reporterName} ·{' '}
              <a href={`mailto:${r.reporterEmail}`} className="underline-offset-4 hover:underline">
                {r.reporterEmail}
              </a>
            </p>
            <p className="whitespace-pre-line">{r.details}</p>
            {r.status === 'open' && (
              <div className="flex flex-wrap gap-2">
                {(['resolved', 'dismissed'] as const).map((status) => (
                  <form key={status} action={updateReport}>
                    <input type="hidden" name="reportId" value={r.id} />
                    <input type="hidden" name="status" value={status} />
                    <Button type="submit" variant="outline">
                      {t(status === 'resolved' ? 'resolve' : 'dismiss')}
                    </Button>
                  </form>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </AdminShell>
  )
}

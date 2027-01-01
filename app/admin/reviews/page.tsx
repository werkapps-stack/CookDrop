import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { Stars } from '@/components/reviews/stars'
import { Button } from '@/components/ui/button'
import { listReviews } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { cn } from '@/lib/utils'
import { updateReviewVisibility } from '../actions'
import { AdminShell } from '../admin-shell'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.reviews'))('title'), robots: { index: false } }
}

export default function AdminReviewsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reviews />
    </Suspense>
  )
}

/** The latest reviews; hide one that breaks the rules, or show it again (D29). */
async function Reviews() {
  const admin = await requireAdmin()
  const [list, t, tReviews, format] = await Promise.all([
    listReviews(admin),
    getTranslations('admin.reviews'),
    getTranslations('reviews'),
    getFormatter(),
  ])
  return (
    <AdminShell current="reviews" title={t('title')}>
      {list.length === 0 && <p className="text-muted-foreground">{t('none')}</p>}
      <ul className="flex flex-col gap-4">
        {list.map((r) => (
          <li
            key={r.id}
            className={cn('flex flex-col gap-3 rounded-xl bg-card p-5 shadow-card', r.isHidden && 'opacity-70')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/@${r.handle}/${r.productSlug}`}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                {r.productTitle} · @{r.handle}
              </Link>
              <Stars rating={r.rating} label={tReviews('rating', { rating: r.rating })} />
            </div>
            <p className="text-sm break-all text-muted-foreground">
              {format.dateTime(r.createdAt, { dateStyle: 'medium', timeStyle: 'short' })} · {r.buyerEmail}
              {r.isHidden && ` · ${t('hidden')}`}
            </p>
            {r.body && <p className="[overflow-wrap:anywhere] whitespace-pre-line">{r.body}</p>}
            {r.creatorReply && (
              <p className="rounded-lg bg-muted p-3 text-sm [overflow-wrap:anywhere] whitespace-pre-line">
                {r.creatorReply}
              </p>
            )}
            <form action={updateReviewVisibility}>
              <input type="hidden" name="reviewId" value={r.id} />
              <input type="hidden" name="hidden" value={String(!r.isHidden)} />
              <Button type="submit" variant="outline">
                {r.isHidden ? t('show') : t('hide')}
              </Button>
            </form>
          </li>
        ))}
      </ul>
    </AdminShell>
  )
}

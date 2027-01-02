import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getFormatter, getTranslations } from 'next-intl/server'
import { EmptyState, PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { Stars } from '@/components/reviews/stars'
import { requireCreator } from '@/lib/dal/creators'
import { listOwnReviews } from '@/lib/dal/reviews'
import { ReplyForm } from './reply-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('reviews'))('studioTitle') }
}

export default function ReviewsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reviews />
    </Suspense>
  )
}

/** Reviews of the creator's products, unanswered first; one reply each (DECISIONS D29). */
async function Reviews() {
  const { creator } = await requireCreator('/studio/reviews')
  const [t, format, reviews] = await Promise.all([getTranslations('reviews'), getFormatter(), listOwnReviews(creator)])

  return (
    <StudioPage>
      <PageHeader title={t('studioTitle')} />
      {reviews.length === 0 ? (
        <EmptyState title={t('emptyTitle')} body={t('emptyBody')} />
      ) : (
        <ul className="flex flex-col gap-4">
          {reviews.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 rounded-xl bg-card p-5 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.productTitle}</p>
                <Stars rating={r.rating} label={t('rating', { rating: r.rating })} />
              </div>
              <p className="text-xs text-muted-foreground">
                {[
                  t('verifiedBuyer'),
                  format.dateTime(r.createdAt, { dateStyle: 'medium' }),
                  r.isHidden && t('hiddenByCookdrop'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {r.body && <p className="[overflow-wrap:anywhere] whitespace-pre-line">{r.body}</p>}
              {r.creatorReply ? (
                <div className="rounded-lg bg-muted p-3 text-sm">
                  <p className="font-medium">{t('yourReply')}</p>
                  <p className="[overflow-wrap:anywhere] whitespace-pre-line">{r.creatorReply}</p>
                </div>
              ) : (
                <ReplyForm reviewId={r.id} />
              )}
            </li>
          ))}
        </ul>
      )}
    </StudioPage>
  )
}

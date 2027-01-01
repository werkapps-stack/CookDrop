import { getFormatter, getTranslations } from 'next-intl/server'
import type { listPublicReviews } from '@/lib/dal/reviews'
import { Stars } from './stars'

type Reviews = Awaited<ReturnType<typeof listPublicReviews>>

/** The product page's reviews: average, count and the 10 latest with the creator's reply (D29). */
export async function ReviewList({ reviews, creatorName }: { reviews: Reviews; creatorName: string }) {
  if (reviews.count === 0) return null
  const [t, format] = await Promise.all([getTranslations('reviews'), getFormatter()])
  const average = format.number(reviews.average, { maximumFractionDigits: 1, minimumFractionDigits: 1 })
  return (
    <section aria-labelledby="reviews-heading" className="flex flex-col gap-3 px-4" data-testid="reviews">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="reviews-heading" className="text-xl">
          {t('title')}
        </h2>
        <p className="flex items-center gap-2 text-sm">
          <Stars rating={reviews.average} label={t('average', { average })} />
          <span className="font-semibold">{average}</span>
          <span className="text-muted-foreground">{t('count', { count: reviews.count })}</span>
        </p>
      </div>
      <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card">
        {reviews.latest.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Stars rating={r.rating} label={t('rating', { rating: r.rating })} />
              <p className="text-xs text-muted-foreground">
                {t('verifiedBuyer')} · {format.dateTime(r.createdAt, { dateStyle: 'medium' })}
              </p>
            </div>
            {r.body && <p className="text-[15px] [overflow-wrap:anywhere] whitespace-pre-line">{r.body}</p>}
            {r.creatorReply && (
              <div className="rounded-lg bg-muted p-3 text-sm">
                <p className="font-medium">{t('replyFrom', { name: creatorName })}</p>
                <p className="[overflow-wrap:anywhere] whitespace-pre-line">{r.creatorReply}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

'use client'

import { useActionState, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Star } from 'lucide-react'
import { saveReviewAction } from '@/app/actions/reviews'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { REVIEW_MAX } from '@/lib/schemas/review'
import { cn } from '@/lib/utils'

/** The buyer's rating and comment, shown once they have opened enough recipes (D29). */
export function ReviewForm({
  productId,
  review,
}: {
  productId: string
  review: { rating: number; body: string | null } | null
}) {
  const t = useTranslations('reviews')
  const tErrors = useTranslations('errors')
  const [state, action, pending] = useActionState(saveReviewAction, null)
  const [rating, setRating] = useState(review?.rating ?? 0)

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card" data-testid="review-form">
      <input type="hidden" name="productId" value={productId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-lg font-semibold">{review ? t('yourReview') : t('rateIt')}</legend>
        {/* Native radios keep keyboard use (arrow keys) and screen readers working; stars are the look. */}
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="cursor-pointer rounded-md p-1 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="rating"
                value={n}
                required
                checked={rating === n}
                onChange={() => setRating(n)}
                className="sr-only"
              />
              <span className="sr-only">{t('rating', { rating: n })}</span>
              <Star aria-hidden className={cn('size-8 text-primary', n <= rating ? 'fill-current' : 'text-border')} />
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor="review-body">{t('comment')}</Label>
        <Textarea
          id="review-body"
          name="body"
          maxLength={REVIEW_MAX}
          defaultValue={review?.body ?? ''}
          rows={3}
          aria-describedby="review-body-hint"
        />
        <p id="review-body-hint" className="text-xs text-muted-foreground">
          {t('commentHint', { max: REVIEW_MAX })}
        </p>
      </div>
      <Button type="submit" disabled={pending || rating === 0} className="self-start">
        {review ? t('update') : t('submit')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(state.error)}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-success">
          {t('saved')}
        </p>
      )}
    </form>
  )
}

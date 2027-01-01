'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { REVIEW_MAX } from '@/lib/schemas/review'
import { replyAction } from './actions'

/** The creator's one reply. It can't be changed once sent, which the hint says. */
export function ReplyForm({ reviewId }: { reviewId: string }) {
  const t = useTranslations('reviews')
  const tErrors = useTranslations('errors')
  const [state, action, pending] = useActionState(replyAction, null)
  const id = `reply-${reviewId}`
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="reviewId" value={reviewId} />
      <Label htmlFor={id}>{t('reply')}</Label>
      <Textarea id={id} name="reply" required maxLength={REVIEW_MAX} rows={2} aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {t('replyHint')}
      </p>
      <Button type="submit" variant="outline" disabled={pending} className="self-start">
        {t('sendReply')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(state.error)}
        </p>
      )}
    </form>
  )
}

'use server'

import { refresh, updateTag } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { tags } from '@/lib/cache-tags'
import { requireCreator } from '@/lib/dal/creators'
import { replyToReview } from '@/lib/dal/reviews'
import { reviewReplySchema } from '@/lib/schemas/review'

/** The creator's one reply to a review of their product (DECISIONS D29). */
export async function replyAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/reviews')
  const parsed = reviewReplySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' }
  const productId = await replyToReview(creator, parsed.data.reviewId, parsed.data.reply)
  if (!productId) return { ok: false, error: 'replyDone' }
  updateTag(tags.reviews(productId))
  refresh()
  return { ok: true }
}

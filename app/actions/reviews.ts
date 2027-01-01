'use server'

import { refresh, updateTag } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { tags } from '@/lib/cache-tags'
import { rateLimit } from '@/lib/dal/rate-limit'
import { saveReview } from '@/lib/dal/reviews'
import { requireViewer } from '@/lib/dal/viewer'
import { reviewSchema } from '@/lib/schemas/review'

/** A buyer rates a product they own, after opening 3 of its recipes (DECISIONS D29). */
export async function saveReviewAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' }
  const viewer = await requireViewer(`/library/${parsed.data.productId}`)
  if (!(await rateLimit(`reviews:${viewer.id}`, 10, 24 * 60 * 60))) return { ok: false, error: 'rateLimited' }

  const result = await saveReview(viewer.id, parsed.data)
  if (!result.ok) return result
  updateTag(tags.reviews(parsed.data.productId))
  refresh()
  return { ok: true }
}

'use server'

import * as Sentry from '@sentry/nextjs'
import { refresh, updateTag } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { tags } from '@/lib/cache-tags'
import { closeReport, getRefundableOrder, setCreatorFee, setCreatorStatus, setReviewHidden } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { closeReportSchema, creatorFeeSchema, creatorStatusSchema, refundSchema } from '@/lib/schemas/admin'
import { reviewVisibilitySchema } from '@/lib/schemas/review'
import { refundCharge } from '@/lib/stripe/refunds'

/**
 * Asks Stripe to refund an order (DECISIONS D26). Nothing is written here: the `charge.refunded`
 * webhook updates the order, takes back the creator's share and ends access on a full refund.
 */
export async function refundOrder(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = refundSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' }
  const { orderId, amount } = parsed.data

  const order = await getRefundableOrder(admin, orderId)
  if (!order) return { ok: false, error: 'notRefundable' }
  if (amount > order.amountTotal - order.amountRefunded) return { ok: false, error: 'refundTooLarge' }

  try {
    await refundCharge({ orderId, chargeId: order.chargeId, amount, refundedBefore: order.amountRefunded })
  } catch (error) {
    Sentry.captureException(error)
    return { ok: false, error: 'refundFailed' }
  }
  return { ok: true }
}

export async function updateCreatorStatus(formData: FormData): Promise<void> {
  const admin = await requireAdmin()
  const parsed = creatorStatusSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return
  const handle = await setCreatorStatus(admin, parsed.data.creatorId, parsed.data.status)
  if (handle) {
    updateTag(tags.creator(parsed.data.creatorId))
    updateTag(tags.handle(handle))
  }
  refresh()
}

export async function updateCreatorFee(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin()
  const parsed = creatorFeeSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, error: 'feeInvalid' }
  if (!(await setCreatorFee(admin, parsed.data.creatorId, parsed.data.feePercent)))
    return { ok: false, error: 'notFound' }
  return { ok: true }
}

export async function updateReport(formData: FormData): Promise<void> {
  const admin = await requireAdmin()
  const parsed = closeReportSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return
  await closeReport(admin, parsed.data.reportId, parsed.data.status)
  refresh()
}

/** Hides a review from the product page, or shows it again (DECISIONS D29). */
export async function updateReviewVisibility(formData: FormData): Promise<void> {
  const admin = await requireAdmin()
  const parsed = reviewVisibilitySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return
  const productId = await setReviewHidden(admin, parsed.data.reviewId, parsed.data.hidden)
  if (productId) updateTag(tags.reviews(productId))
  refresh()
}

'use server'

import * as Sentry from '@sentry/nextjs'
import { refresh } from 'next/cache'
import { z } from 'zod'
import type { ActionResult } from '@/lib/action-result'
import { requireCreator } from '@/lib/dal/creators'
import { createCode, deactivateCode } from '@/lib/dal/discounts'
import { rateLimit } from '@/lib/dal/rate-limit'
import { discountCodeSchema } from '@/lib/schemas/discount'
import { createCoupon, deleteCoupon } from '@/lib/stripe/discounts'

/** Discount codes in the studio (DECISIONS D28): create one, or stop one. */

export async function createCodeAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/codes')
  const parsed = discountCodeSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { ok: false, error: 'invalid', details: [...new Set(parsed.error.issues.map((i) => i.message))] }
  }
  if (!(await rateLimit(`codes:${creator.id}`, 30, 60 * 60))) return { ok: false, error: 'rateLimited' }
  try {
    const result = await createCode(creator, parsed.data, {
      makeCoupon: (c) =>
        createCoupon({
          id: c.id,
          code: c.code,
          creatorId: creator.id,
          percentOff: c.percentOff,
          maxRedemptions: c.maxRedemptions ?? null,
          expiresAt: c.expiresOn ?? null,
        }),
      dropCoupon: deleteCoupon,
    })
    if (!result.ok) return result
  } catch (error) {
    Sentry.captureException(error)
    return { ok: false, error: 'codeFailed' }
  }
  refresh()
  return { ok: true }
}

export async function deactivateCodeAction(formData: FormData): Promise<void> {
  const { creator } = await requireCreator('/studio/codes')
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) return
  // Our table stops the code at once; the coupon in Stripe is only tidied up.
  const couponId = await deactivateCode(creator, id.data)
  if (couponId) await deleteCoupon(couponId).catch((error) => Sentry.captureException(error))
  refresh()
}

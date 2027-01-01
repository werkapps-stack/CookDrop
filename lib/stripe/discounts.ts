import 'server-only'
import Stripe from 'stripe'
import { stripe } from './client'

/**
 * One Stripe Coupon per discount code (DECISIONS D28). No Promotion Codes: their texts are unique
 * across the platform, and our table decides which code applies to which product.
 */
export async function createCoupon(c: {
  id: string
  code: string
  creatorId: string
  percentOff: number
  maxRedemptions: number | null
  expiresAt: Date | null
}): Promise<string> {
  const coupon = await stripe().coupons.create(
    {
      name: c.code, // shown to the buyer in Checkout
      percent_off: c.percentOff,
      duration: 'once', // a subscription's first payment only
      ...(c.maxRedemptions ? { max_redemptions: c.maxRedemptions } : {}),
      ...(c.expiresAt ? { redeem_by: Math.floor(c.expiresAt.getTime() / 1000) } : {}),
      metadata: { discount_code_id: c.id, creator_id: c.creatorId },
    },
    { idempotencyKey: `coupon_${c.id}` },
  )
  return coupon.id
}

/** Removes a coupon; one that's already gone counts as done. Orders that used it are unaffected. */
export async function deleteCoupon(id: string): Promise<void> {
  try {
    await stripe().coupons.del(id)
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeInvalidRequestError && error.code === 'resource_missing')) throw error
  }
}

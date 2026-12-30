'use server'

import * as Sentry from '@sentry/nextjs'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import type { ActionResult } from '@/lib/action-result'
import { auth } from '@/lib/auth'
import { claimCheckoutSignIn, getBuyableProduct, getStripeCustomerId, hasEntitlement } from '@/lib/dal/orders'
import { clientIp, rateLimit } from '@/lib/dal/rate-limit'
import { getViewer } from '@/lib/dal/viewer'
import { CHECKOUT_SESSION_ID } from '@/lib/schemas/checkout'
import { createCheckoutSession } from '@/lib/stripe/checkout'

const HOUR = 60 * 60

const startSchema = z.object({ productId: z.uuid(), waiver: z.literal('on') })

/** "Get the cookbook": checks the product and the buyer, then sends them to Stripe Checkout. */
export async function startCheckout(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = startSchema.safeParse({ productId: formData.get('productId'), waiver: formData.get('waiver') })
  if (!parsed.success) {
    return { ok: false, error: formData.get('waiver') === 'on' ? 'notForSale' : 'waiverRequired' }
  }
  if (!(await rateLimit(`checkout:ip:${await clientIp()}`, 20, HOUR))) return { ok: false, error: 'rateLimited' }

  const product = await getBuyableProduct(parsed.data.productId)
  // Subscriptions sell from M4 part 2; payouts must be ready so the creator can be paid (D23).
  if (!product || product.type !== 'cookbook' || product.payoutStatus !== 'ready') {
    return { ok: false, error: 'notForSale' }
  }
  const viewer = await getViewer()
  if (viewer?.id === product.creatorUserId) return { ok: false, error: 'ownProduct' }
  if (viewer && (await hasEntitlement(viewer.id, product.id))) redirect(`/library/${product.id}`)

  let url: string
  try {
    url = await createCheckoutSession({
      product,
      handle: product.handle,
      buyer: viewer
        ? { id: viewer.id, email: viewer.email, stripeCustomerId: await getStripeCustomerId(viewer.id) }
        : null,
      waiverAt: new Date(),
    })
  } catch (error) {
    Sentry.captureException(error)
    return { ok: false, error: 'checkoutFailed' }
  }
  redirect(url)
}

/** The success page's one-time sign-in for a buyer this purchase created (D23). */
export async function signInAfterCheckout(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const sessionId = formData.get('sessionId')
  if (typeof sessionId !== 'string' || !CHECKOUT_SESSION_ID.test(sessionId))
    return { ok: false, error: 'signinExpired' }
  if (!(await rateLimit(`checkout-signin:ip:${await clientIp()}`, 10, HOUR))) return { ok: false, error: 'rateLimited' }

  const claim = await claimCheckoutSignIn(sessionId)
  if (!claim) return { ok: false, error: 'signinExpired' }
  try {
    await auth.api.signInAfterCheckout({ body: { userId: claim.buyerId }, headers: await headers() })
  } catch (error) {
    Sentry.captureException(error)
    return { ok: false, error: 'signinExpired' }
  }
  redirect(claim.productId ? `/library/${claim.productId}` : '/library')
}

'use server'

import * as Sentry from '@sentry/nextjs'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import Stripe from 'stripe'
import { z } from 'zod'
import type { ActionResult } from '@/lib/action-result'
import { auth } from '@/lib/auth'
import { hasEntitlement } from '@/lib/dal/library'
import { findOffer, type CodeOffer } from '@/lib/dal/discounts'
import { claimCheckoutSignIn, getBuyableProduct, getStripeCustomerId } from '@/lib/dal/orders'
import { clientIp, rateLimit } from '@/lib/dal/rate-limit'
import { countProductEvent } from '@/lib/dal/sales'
import { getViewer } from '@/lib/dal/viewer'
import { CHECKOUT_SESSION_ID } from '@/lib/schemas/checkout'
import { codeParamSchema } from '@/lib/schemas/discount'
import { createCheckoutSession } from '@/lib/stripe/checkout'
import { requestLocale } from '@/lib/i18n/request-locale'

const HOUR = 60 * 60

const startSchema = z.object({ productId: z.uuid(), waiver: z.literal('on') })

/**
 * "Get the cookbook" / "Join": checks the product, the buyer and the code, then sends them to
 * Stripe Checkout.
 */
export async function startCheckout(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = startSchema.safeParse({ productId: formData.get('productId'), waiver: formData.get('waiver') })
  if (!parsed.success) {
    return { ok: false, error: formData.get('waiver') === 'on' ? 'notForSale' : 'waiverRequired' }
  }
  if (!(await rateLimit(`checkout:ip:${await clientIp()}`, 20, HOUR))) return { ok: false, error: 'rateLimited' }

  const product = await getBuyableProduct(parsed.data.productId)
  // Payouts must be ready so the creator can be paid (D23).
  if (!product || product.payoutStatus !== 'ready') {
    return { ok: false, error: 'notForSale' }
  }
  const viewer = await getViewer()
  if (viewer?.id === product.creatorUserId) return { ok: false, error: 'ownProduct' }
  if (viewer && (await hasEntitlement(viewer.id, product.id))) redirect(`/library/${product.id}`)

  const rawCode = formData.get('code')
  let discount: CodeOffer | null = null
  if (typeof rawCode === 'string' && rawCode !== '') {
    discount = await findOffer(product, codeParamSchema.parse(rawCode))
    if (!discount) return { ok: false, error: 'codeInvalid' }
  }

  let url: string
  try {
    url = await createCheckoutSession({
      product,
      handle: product.handle,
      buyer: viewer
        ? { id: viewer.id, email: viewer.email, stripeCustomerId: await getStripeCustomerId(viewer.id) }
        : null,
      waiverAt: new Date(),
      discount,
      locale: await requestLocale(),
    })
  } catch (error) {
    // Stripe refuses a coupon that is used up or expired there.
    if (discount && error instanceof Stripe.errors.StripeInvalidRequestError) return { ok: false, error: 'codeInvalid' }
    Sentry.captureException(error)
    return { ok: false, error: 'checkoutFailed' }
  }
  after(() => countProductEvent(product.id, 'checkouts').catch((error) => Sentry.captureException(error)))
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

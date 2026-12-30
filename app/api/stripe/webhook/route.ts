import * as Sentry from '@sentry/nextjs'
import type Stripe from 'stripe'
import { failDelayedCheckout, fulfilCheckout } from '@/lib/checkout'
import { beginEvent, endEvent } from '@/lib/dal/orders'
import { env } from '@/lib/env'
import { stripe } from '@/lib/stripe/client'

/**
 * Platform events (snapshot payload) for purchases (DECISIONS D11, D23). Each event is logged and
 * skipped once processed; the handlers re-read the session from Stripe, so repeats and
 * out-of-order delivery are harmless. Errors return 500 so Stripe retries.
 */
/** Events to subscribe to in the Stripe Dashboard (docs/DEPLOY.md). */
const CHECKOUT_EVENTS = new Set<string>([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
])

export async function POST(request: Request) {
  const secret = env.STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret || !signature) return new Response('Not configured', { status: 400 })

  let event: Stripe.Event
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret)
  } catch {
    return new Response('Bad signature', { status: 400 })
  }
  if (!CHECKOUT_EVENTS.has(event.type)) return new Response('ok')

  const session = event.data.object as Stripe.Checkout.Session
  // Subscriptions arrive in M4 part 2 (PLAN.md); their sessions are left alone until then.
  if (session.mode !== 'payment') return new Response('ok')
  if (!(await beginEvent(event.id, event.type))) return new Response('ok')

  try {
    if (event.type === 'checkout.session.async_payment_failed') await failDelayedCheckout(session.id)
    else await fulfilCheckout(session.id)
    await endEvent(event.id)
    return new Response('ok')
  } catch (error) {
    await endEvent(event.id, error).catch(() => {})
    Sentry.captureException(error, { tags: { stripe_event: event.type } })
    return new Response('Retry later', { status: 500 })
  }
}

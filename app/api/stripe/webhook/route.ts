import * as Sentry from '@sentry/nextjs'
import type Stripe from 'stripe'
import { failDelayedCheckout, failInvoice, fulfilCheckout, fulfilInvoice, syncSubscription } from '@/lib/checkout'
import { beginEvent, endEvent } from '@/lib/dal/orders'
import { env } from '@/lib/env'
import { openDispute, settleCharge } from '@/lib/refunds'
import { idOf } from '@/lib/stripe/checkout'
import { stripe } from '@/lib/stripe/client'

/**
 * Platform events (snapshot payload) for purchases, subscriptions, refunds and disputes
 * (DECISIONS D11, D23, D24, D26).
 * Each event is logged and skipped once processed; the handlers re-read the object from Stripe, so
 * repeats and out-of-order delivery are harmless. Errors return 500 so Stripe retries.
 */

/** The work for an event, or undefined when there is nothing to do. */
type Work = () => Promise<void>

function onSession(event: Stripe.Event): Work | undefined {
  const session = event.data.object as Stripe.Checkout.Session
  if (session.mode === 'payment') {
    return event.type === 'checkout.session.async_payment_failed'
      ? () => failDelayedCheckout({ sessionId: session.id })
      : () => fulfilCheckout(session.id)
  }
  // Subscriptions: money and failures arrive as invoice events. The session only links the first
  // invoice to the success page.
  const invoiceId = idOf(session.invoice)
  if (session.mode === 'subscription' && event.type === 'checkout.session.completed' && invoiceId) {
    return () => fulfilInvoice(invoiceId, session.id)
  }
}

function onInvoice(event: Stripe.Event): Work | undefined {
  const invoice = event.data.object as Stripe.Invoice
  // One-off purchases get an invoice too; only subscription invoices matter here.
  if (!invoice.parent?.subscription_details) return
  return event.type === 'invoice.paid' ? () => fulfilInvoice(invoice.id) : () => failInvoice(invoice)
}

function onSubscription(event: Stripe.Event): Work {
  const sub = event.data.object as Stripe.Subscription
  return () => syncSubscription(sub.id)
}

/** Refunds and disputes (D26): whatever started them, the charge is re-read and settled. */
function onCharge(event: Stripe.Event): Work | undefined {
  const object = event.data.object as Stripe.Charge | Stripe.Dispute
  const chargeId = object.object === 'charge' ? object.id : idOf(object.charge)
  if (!chargeId) return
  return event.type === 'charge.dispute.created'
    ? () => openDispute(chargeId)
    : () => settleCharge(chargeId).then(() => {})
}

/** Events to subscribe to in the Stripe Dashboard (docs/DEPLOY.md). */
const ROUTES: Record<string, (event: Stripe.Event) => Work | undefined> = {
  'checkout.session.completed': onSession,
  'checkout.session.async_payment_succeeded': onSession,
  'checkout.session.async_payment_failed': onSession,
  'invoice.paid': onInvoice,
  'invoice.payment_failed': onInvoice,
  'customer.subscription.updated': onSubscription,
  'customer.subscription.deleted': onSubscription,
  'charge.refunded': onCharge,
  'charge.dispute.created': onCharge,
  'charge.dispute.closed': onCharge,
}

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
  const handle = ROUTES[event.type]?.(event)
  if (!handle) return new Response('ok')
  if (!(await beginEvent(event.id, event.type))) return new Response('ok')

  try {
    await handle()
    await endEvent(event.id)
    return new Response('ok')
  } catch (error) {
    await endEvent(event.id, error).catch(() => {})
    Sentry.captureException(error, { tags: { stripe_event: event.type } })
    return new Response('Retry later', { status: 500 })
  }
}

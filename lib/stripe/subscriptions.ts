import 'server-only'
import type Stripe from 'stripe'
import { chargeOf, codeOf, idOf, localeOf, readPaymentIntent, waiverOf, type CheckoutFacts } from './checkout'
import { stripe } from './client'

/** Stripe calls for vault subscriptions (spec: Stripe integration § 4, 5, 7; DECISIONS D24). */

const sum = (items: Array<{ amount: number }> | null | undefined) =>
  (items ?? []).reduce((total, item) => total + item.amount, 0)

const dateOf = (seconds: number) => new Date(seconds * 1000)

/**
 * A subscription invoice as order facts, read fresh from Stripe. Null for invoices that don't
 * belong to a subscription (one-off purchases get an invoice too). `sessionId` is passed when the
 * invoice is reached through its Checkout Session, so the first order can be found from the
 * success page.
 */
export async function readInvoice(invoiceId: string, sessionId: string | null): Promise<CheckoutFacts | null> {
  const inv = await stripe().invoices.retrieve(invoiceId, { expand: ['payments'] })
  const details = inv.parent?.subscription_details
  if (!details) return null
  const metadata = details.metadata

  const payment = inv.payments?.data.find((p) => p.status === 'paid')
  const intentId = idOf(payment?.payment.payment_intent)
  const { chargeId, fee } = chargeOf(intentId ? await readPaymentIntent(intentId) : null, inv.currency)
  const amountDiscount = sum(inv.total_discount_amounts)
  const periodEnd = Math.max(0, ...inv.lines.data.map((line) => line.period.end))

  return {
    sessionId,
    state: inv.status === 'paid' ? 'paid' : inv.status === 'open' ? 'pending' : 'open', // draft, void: nothing to do
    productId: metadata?.product_id ?? null,
    waiverAt: waiverOf(metadata),
    locale: localeOf(metadata),
    buyerId: metadata?.buyer_id ?? null,
    email: inv.customer_email,
    country: inv.customer_address?.country ?? null,
    customerId: idOf(inv.customer),
    currency: inv.currency,
    amountSubtotal: inv.subtotal,
    amountDiscount,
    amountTax: sum(inv.total_taxes),
    amountTotal: inv.total,
    discountCode: codeOf(metadata, amountDiscount),
    paymentIntentId: intentId,
    chargeId,
    stripeFee: inv.total === 0 ? 0 : fee,
    invoiceId: inv.id,
    subscriptionId: idOf(details.subscription),
    periodEnd: periodEnd > 0 ? dateOf(periodEnd) : null,
    isRenewal: inv.billing_reason !== 'subscription_create',
  }
}

export type SubscriptionFacts = { id: string; status: Stripe.Subscription.Status; periodEnd: Date | null }

export async function readSubscription(id: string): Promise<SubscriptionFacts> {
  const sub = await stripe().subscriptions.retrieve(id)
  const end = Math.max(0, ...sub.items.data.map((item) => item.current_period_end))
  return { id: sub.id, status: sub.status, periodEnd: end > 0 ? dateOf(end) : null }
}

/** Ends a subscription now (account deletion). Already-ended subscriptions count as done. */
export async function cancelSubscription(id: string): Promise<void> {
  try {
    await stripe().subscriptions.cancel(id)
  } catch (error) {
    const { status } = await readSubscription(id)
    if (status !== 'canceled' && status !== 'incomplete_expired') throw error
  }
}

/**
 * Customer Portal for the customer that pays this subscription: update the card, cancel, see
 * invoices. Returns its URL.
 */
export async function createPortalSession(subscriptionId: string, returnUrl: string): Promise<string> {
  const sub = await stripe().subscriptions.retrieve(subscriptionId)
  const customer = idOf(sub.customer)
  if (!customer) throw new Error('Subscription has no customer')
  const session = await stripe().billingPortal.sessions.create({ customer, return_url: returnUrl })
  return session.url
}

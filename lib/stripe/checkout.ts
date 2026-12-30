import 'server-only'
import type Stripe from 'stripe'
import { TAX_CODE } from '@/lib/config'
import { env } from '@/lib/env'
import { productUrl } from '@/lib/links'
import { stripe } from './client'

/** Stripe calls for buying a cookbook (spec: Stripe integration § 3, 5; DECISIONS D23). */

const appUrl = () => env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')

export type CheckoutInput = {
  product: { id: string; creatorId: string; title: string; slug: string; priceCents: number; currency: string }
  handle: string
  buyer: { id: string; email: string; stripeCustomerId: string | null } | null
  waiverAt: Date
}

/** A hosted Checkout page for one cookbook. Returns its URL. */
export async function createCheckoutSession({ product, handle, buyer, waiverAt }: CheckoutInput): Promise<string> {
  const metadata = { product_id: product.id, creator_id: product.creatorId }
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        // Inline price: no Product/Price objects to keep in sync (D23). VAT is included in the price.
        price_data: {
          currency: product.currency,
          unit_amount: product.priceCents,
          tax_behavior: 'inclusive',
          product_data: { name: product.title, tax_code: TAX_CODE, metadata },
        },
      },
    ],
    ...(buyer?.stripeCustomerId
      ? { customer: buyer.stripeCustomerId, customer_update: { address: 'auto', name: 'auto' } }
      : { customer_creation: 'always', customer_email: buyer?.email }),
    client_reference_id: buyer?.id,
    automatic_tax: { enabled: true, liability: { type: 'self' } },
    invoice_creation: { enabled: true, invoice_data: { issuer: { type: 'self' }, metadata } },
    billing_address_collection: 'auto',
    // Charge in the product's currency, so the split and the transfer use one currency.
    adaptive_pricing: { enabled: false },
    payment_intent_data: { transfer_group: `product_${product.id}`, metadata },
    metadata: { ...metadata, withdrawal_waiver_at: waiverAt.toISOString() },
    success_url: `${appUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: productUrl(handle, product.slug),
  })
  if (!session.url) throw new Error('Checkout Session has no URL')
  return session.url
}

/** What the webhook needs from a Checkout Session, read fresh from Stripe. */
export type CheckoutFacts = {
  sessionId: string
  /** paid: money is in. pending: a delayed method (SEPA) is still clearing. open: not finished. */
  state: 'paid' | 'pending' | 'open'
  productId: string | null
  waiverAt: Date | null
  buyerId: string | null
  email: string | null
  country: string | null
  customerId: string | null
  currency: string
  amountSubtotal: number
  amountDiscount: number
  amountTax: number
  amountTotal: number
  paymentIntentId: string | null
  chargeId: string | null
  /** Stripe's processing fee; null until the charge has a balance transaction. */
  stripeFee: number | null
  invoiceId: string | null
}

const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : (value?.id ?? null)

export async function readCheckout(sessionId: string): Promise<CheckoutFacts> {
  const s = await stripe().checkout.sessions.retrieve(sessionId, {
    expand: ['payment_intent.latest_charge.balance_transaction'],
  })
  const intent = typeof s.payment_intent === 'object' ? s.payment_intent : null
  const charge = intent && typeof intent.latest_charge === 'object' ? intent.latest_charge : null
  const balance = charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null
  if (balance && balance.currency !== s.currency) {
    // Only possible if the platform settles in another currency; the split would be wrong.
    throw new Error(`Fee currency ${balance.currency} differs from charge currency ${s.currency}`)
  }
  const waiver = s.metadata?.withdrawal_waiver_at ? new Date(s.metadata.withdrawal_waiver_at) : null

  return {
    sessionId: s.id,
    state: stateOf(s),
    productId: s.metadata?.product_id ?? null,
    waiverAt: waiver && !Number.isNaN(waiver.getTime()) ? waiver : null,
    buyerId: s.client_reference_id,
    email: s.customer_details?.email ?? null,
    country: s.customer_details?.address?.country ?? null,
    customerId: idOf(s.customer),
    currency: s.currency ?? 'eur',
    amountSubtotal: s.amount_subtotal ?? 0,
    amountDiscount: s.total_details?.amount_discount ?? 0,
    amountTax: s.total_details?.amount_tax ?? 0,
    amountTotal: s.amount_total ?? 0,
    paymentIntentId: idOf(s.payment_intent),
    chargeId: charge?.id ?? null,
    stripeFee: s.amount_total === 0 ? 0 : (balance?.fee ?? null),
    invoiceId: idOf(s.invoice),
  }
}

function stateOf(s: Stripe.Checkout.Session): CheckoutFacts['state'] {
  if (s.status !== 'complete') return 'open'
  return s.payment_status === 'unpaid' ? 'pending' : 'paid' // 'no_payment_required' counts as paid
}

/**
 * The creator's share. `source_transaction` makes Stripe move it once the charge settles; the
 * idempotency key makes a retried webhook reuse the same transfer.
 */
export async function transferToCreator(t: {
  orderId: string
  amount: number
  currency: string
  destination: string
  chargeId: string
}): Promise<string> {
  const transfer = await stripe().transfers.create(
    {
      amount: t.amount,
      currency: t.currency,
      destination: t.destination,
      source_transaction: t.chargeId,
      transfer_group: `order_${t.orderId}`,
      metadata: { order_id: t.orderId },
    },
    { idempotencyKey: `transfer_${t.orderId}` },
  )
  return transfer.id
}

import 'server-only'
import type Stripe from 'stripe'
import { TAX_CODE } from '@/lib/config'
import { env } from '@/lib/env'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/locale'
import { productUrl } from '@/lib/links'
import { stripe } from './client'

/** Stripe calls for buying a cookbook (spec: Stripe integration § 3, 5; DECISIONS D23). */

const appUrl = () => env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')

export type CheckoutInput = {
  product: {
    id: string
    creatorId: string
    title: string
    slug: string
    priceCents: number
    currency: string
    /** Set for subscriptions: the vault renews every month or year. */
    interval: 'month' | 'year' | null
  }
  handle: string
  buyer: { id: string; email: string; stripeCustomerId: string | null } | null
  waiverAt: Date
  /** A creator's code, already checked against our table (D28). */
  discount: { code: string; couponId: string } | null
  /** The buyer's language: Stripe's page shows in it, and our emails use it (D33). */
  locale: Locale
}

/** A hosted Checkout page for one cookbook or vault subscription. Returns its URL. */
export async function createCheckoutSession({
  product,
  handle,
  buyer,
  waiverAt,
  discount,
  locale,
}: CheckoutInput): Promise<string> {
  const metadata = { product_id: product.id, creator_id: product.creatorId }
  // Kept on the session and, for subscriptions, on every invoice (renewals have no session).
  const purchase = {
    ...metadata,
    withdrawal_waiver_at: waiverAt.toISOString(),
    locale,
    ...(buyer ? { buyer_id: buyer.id } : {}),
    ...(discount ? { discount_code: discount.code } : {}),
  }
  const common = {
    line_items: [
      {
        quantity: 1,
        // Inline price: no Product/Price objects to keep in sync (D23). VAT is included in the price.
        // A subscription keeps the price it started with when the creator changes it later.
        price_data: {
          currency: product.currency,
          unit_amount: product.priceCents,
          tax_behavior: 'inclusive',
          product_data: { name: product.title, tax_code: TAX_CODE, metadata },
          ...(product.interval ? { recurring: { interval: product.interval } } : {}),
        },
      },
    ],
    ...(buyer?.stripeCustomerId
      ? { customer: buyer.stripeCustomerId, customer_update: { address: 'auto', name: 'auto' } }
      : { customer_email: buyer?.email }),
    client_reference_id: buyer?.id,
    ...(discount ? { discounts: [{ coupon: discount.couponId }] } : {}),
    automatic_tax: { enabled: true, liability: { type: 'self' } },
    billing_address_collection: 'auto',
    // Charge in the product's currency, so the split and the transfer use one currency.
    adaptive_pricing: { enabled: false },
    metadata: purchase,
    locale,
    success_url: `${appUrl()}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: productUrl(handle, product.slug),
  } satisfies Stripe.Checkout.SessionCreateParams

  const session = await stripe().checkout.sessions.create(
    product.interval
      ? {
          ...common,
          mode: 'subscription',
          subscription_data: { invoice_settings: { issuer: { type: 'self' } }, metadata: purchase },
        }
      : {
          ...common,
          mode: 'payment',
          ...(buyer?.stripeCustomerId ? {} : { customer_creation: 'always' }),
          invoice_creation: { enabled: true, invoice_data: { issuer: { type: 'self' }, metadata } },
          // No transfer_group here: the creator's transfer sets `order_<id>` (its refunds look it up by
          // that), and Stripe refuses a group on a transfer whose charge already has one.
          payment_intent_data: { metadata },
        },
  )
  if (!session.url) throw new Error('Checkout Session has no URL')
  return session.url
}

/** What the webhook needs from a Checkout Session, read fresh from Stripe. */
export type CheckoutFacts = {
  /** Null for a subscription invoice read on its own (renewals have no session). */
  sessionId: string | null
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
  /** The creator's code, when it gave a discount on this payment. */
  discountCode: string | null
  paymentIntentId: string | null
  chargeId: string | null
  /** Stripe's processing fee; null until the charge has a balance transaction. */
  stripeFee: number | null
  invoiceId: string | null
  /** Set for subscription invoices; their order is keyed by `invoiceId`. */
  subscriptionId: string | null
  /** End of the period a subscription invoice pays for. */
  periodEnd: Date | null
  /** A subscription invoice after the first one. */
  isRenewal: boolean
  /** The language the buyer checked out in (our metadata). */
  locale: Locale
}

export const idOf = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : (value?.id ?? null)

const CHARGE_EXPAND = 'latest_charge.balance_transaction'

/** The charge and Stripe's fee behind a PaymentIntent expanded with `CHARGE_EXPAND`. */
export function chargeOf(intent: Stripe.PaymentIntent | null, currency: string | null) {
  const charge = intent && typeof intent.latest_charge === 'object' ? intent.latest_charge : null
  const balance = charge && typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null
  if (balance && balance.currency !== currency) {
    // Only possible if the platform settles in another currency; the split would be wrong.
    throw new Error(`Fee currency ${balance.currency} differs from charge currency ${currency}`)
  }
  return { chargeId: charge?.id ?? null, fee: balance?.fee ?? null }
}

/** The code from our metadata, only when Stripe actually took money off (D28). */
export const codeOf = (metadata: Stripe.Metadata | null | undefined, amountDiscount: number) =>
  amountDiscount > 0 ? (metadata?.discount_code ?? null) : null

export const localeOf = (metadata: Stripe.Metadata | null | undefined): Locale =>
  isLocale(metadata?.locale) ? metadata.locale : DEFAULT_LOCALE

export function waiverOf(metadata: Stripe.Metadata | null | undefined): Date | null {
  const waiver = metadata?.withdrawal_waiver_at ? new Date(metadata.withdrawal_waiver_at) : null
  return waiver && !Number.isNaN(waiver.getTime()) ? waiver : null
}

export async function readCheckout(sessionId: string): Promise<CheckoutFacts> {
  const s = await stripe().checkout.sessions.retrieve(sessionId, { expand: [`payment_intent.${CHARGE_EXPAND}`] })
  const intent = typeof s.payment_intent === 'object' ? s.payment_intent : null
  const { chargeId, fee } = chargeOf(intent, s.currency)

  return {
    sessionId: s.id,
    state: stateOf(s),
    productId: s.metadata?.product_id ?? null,
    waiverAt: waiverOf(s.metadata),
    buyerId: s.client_reference_id,
    email: s.customer_details?.email ?? null,
    country: s.customer_details?.address?.country ?? null,
    customerId: idOf(s.customer),
    currency: s.currency ?? 'eur',
    amountSubtotal: s.amount_subtotal ?? 0,
    amountDiscount: s.total_details?.amount_discount ?? 0,
    amountTax: s.total_details?.amount_tax ?? 0,
    amountTotal: s.amount_total ?? 0,
    discountCode: codeOf(s.metadata, s.total_details?.amount_discount ?? 0),
    paymentIntentId: idOf(s.payment_intent),
    chargeId,
    stripeFee: s.amount_total === 0 ? 0 : fee,
    invoiceId: idOf(s.invoice),
    subscriptionId: null,
    periodEnd: null,
    isRenewal: false,
    locale: localeOf(s.metadata),
  }
}

/** Reads a PaymentIntent with its charge and fee (`CHARGE_EXPAND`). */
export async function readPaymentIntent(id: string) {
  return stripe().paymentIntents.retrieve(id, { expand: [CHARGE_EXPAND] })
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

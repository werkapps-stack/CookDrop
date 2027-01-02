import 'server-only'
import * as Sentry from '@sentry/nextjs'
import type Stripe from 'stripe'
import { getTranslations } from 'next-intl/server'
import { auth } from '@/lib/auth'
import {
  failCheckout,
  getSaleNotice,
  getSubscriptionBuyer,
  getTransferInput,
  recordCheckout,
  saveSplit,
  syncSubscriptionAccess,
  type OrderKey,
} from '@/lib/dal/orders'
import { sendEmail } from '@/lib/email'
import { actionEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'
import { formatPrice } from '@/lib/format'
import type { Locale } from '@/lib/i18n/locale'
import { productUrl } from '@/lib/links'
import { settleCharge } from '@/lib/refunds'
import { idOf, readCheckout, transferToCreator, type CheckoutFacts } from '@/lib/stripe/checkout'
import { calculateSplit } from '@/lib/stripe/split'
import { readInvoice, readSubscription } from '@/lib/stripe/subscriptions'

/**
 * Turns payments into orders, access and the creator's transfer (DECISIONS D23, D24). Everything is
 * read fresh from Stripe, so it's safe to run for every event, repeated or out of order. Throws
 * when Stripe should retry (the transfer or the fee isn't there yet).
 */

/** A one-off Checkout Session. */
export async function fulfilCheckout(sessionId: string): Promise<void> {
  await fulfil(await readCheckout(sessionId))
}

/**
 * A subscription invoice: the first one (also reached from its Checkout Session) or a renewal.
 * Each paid invoice is its own order with its own transfer.
 */
export async function fulfilInvoice(invoiceId: string, sessionId: string | null = null): Promise<void> {
  const facts = await readInvoice(invoiceId, sessionId)
  if (facts) await fulfil(facts)
}

async function fulfil(facts: CheckoutFacts) {
  if (facts.state === 'open') return
  const order = await recordCheckout(facts)
  // Emails first: only this call sees `becamePaid`, and the transfer below may throw for a retry.
  // A lost email must not make Stripe resend the event, so failures are only reported.
  if (order.becamePaid) {
    if (order.product && !facts.isRenewal) {
      await sendWelcome(order.buyer.email, order.product, facts.locale).catch((error) => Sentry.captureException(error))
    }
    await sendSaleNotice(order.orderId).catch((error) => Sentry.captureException(error))
  }
  if (order.needsTransfer) {
    await sendCreatorShare(order.orderId, facts)
    // A refund or dispute came first: take back what the buyer got back (D26).
    if (order.status !== 'paid' && facts.chargeId) await settleCharge(facts.chargeId)
  }
}

/** A delayed payment (SEPA) bounced: the order is marked failed and the buyer can try again. */
export async function failDelayedCheckout(key: OrderKey): Promise<void> {
  const failed = await failCheckout(key)
  if (failed) await sendPaymentFailed(failed).catch((error) => Sentry.captureException(error))
}

/**
 * A subscription payment failed (`invoice.payment_failed`, snapshot). The first payment fails like
 * a one-off one. A renewal makes access past due while Stripe retries; the buyer is emailed once
 * per invoice, on the first failed attempt.
 */
export async function failInvoice(invoice: Stripe.Invoice): Promise<void> {
  const subscriptionId = idOf(invoice.parent?.subscription_details?.subscription)
  if (!subscriptionId) return
  if (invoice.billing_reason === 'subscription_create') return failDelayedCheckout({ invoiceId: invoice.id })
  await syncSubscription(subscriptionId)
  if (invoice.attempt_count !== 1) return
  const buyer = await getSubscriptionBuyer(subscriptionId)
  if (buyer) await sendRenewalFailed(buyer).catch((error) => Sentry.captureException(error))
}

/** `customer.subscription.updated/deleted`: re-read the subscription and mirror it on access. */
export async function syncSubscription(subscriptionId: string): Promise<void> {
  await syncSubscriptionAccess(await readSubscription(subscriptionId))
}

async function sendRenewalFailed(buyer: { email: string; locale: Locale; title: string }) {
  const t = await getTranslations({ locale: buyer.locale, namespace: 'email.renewalFailed' })
  await sendEmail({
    to: buyer.email,
    subject: t('subject', { title: buyer.title }),
    ...actionEmail({
      lang: buyer.locale,
      url: new URL('/account', env.NEXT_PUBLIC_APP_URL).toString(),
      t: {
        preview: t('preview', { title: buyer.title }),
        heading: t('heading'),
        body: t('body', { title: buyer.title }),
        button: t('button'),
        ignore: t('ignore'),
      },
    }),
  })
}

async function sendPaymentFailed(failed: {
  email: string
  locale: Locale
  title: string
  handle: string
  slug: string
}) {
  const t = await getTranslations({ locale: failed.locale, namespace: 'email.paymentFailed' })
  await sendEmail({
    to: failed.email,
    subject: t('subject', { title: failed.title }),
    ...actionEmail({
      lang: failed.locale,
      url: productUrl(failed.handle, failed.slug),
      t: {
        preview: t('preview', { title: failed.title }),
        heading: t('heading'),
        body: t('body', { title: failed.title }),
        button: t('button'),
        ignore: t('ignore'),
      },
    }),
  })
}

/** "New sale" to the creator, unless they turned it off (spec: creator emails; D29). */
async function sendSaleNotice(orderId: string) {
  const sale = await getSaleNotice(orderId)
  if (!sale) return
  const t = await getTranslations({ locale: sale.locale, namespace: 'email.newSale' })
  const amount = formatPrice(sale.amountTotal, sale.currency, sale.locale)
  await sendEmail({
    to: sale.email,
    subject: t('subject', { title: sale.title, amount }),
    ...actionEmail({
      lang: sale.locale,
      url: new URL('/studio/sales', env.NEXT_PUBLIC_APP_URL).toString(),
      t: {
        preview: t('preview', { title: sale.title, amount }),
        heading: t('heading'),
        body: t('body', { title: sale.title, amount }),
        button: t('button'),
        ignore: t('ignore'),
      },
    }),
  })
}

async function sendCreatorShare(orderId: string, facts: CheckoutFacts) {
  const input = await getTransferInput(orderId)
  if (!input) {
    Sentry.captureMessage('Paid order without a creator: no transfer sent', { extra: { orderId } })
    return
  }
  if (facts.stripeFee === null) throw new Error('Stripe fee not available yet')
  const split = calculateSplit({
    amountTotal: input.amountTotal,
    amountTax: input.amountTax,
    feeBps: input.feeBps,
    stripeFee: facts.stripeFee,
  })
  let transferId: string | null = null
  if (split.creatorAmount > 0) {
    if (!input.accountId || !input.chargeId) throw new Error('Transfer needs a payout account and a charge')
    transferId = await transferToCreator({
      orderId,
      amount: split.creatorAmount,
      currency: input.currency,
      destination: input.accountId,
      chargeId: input.chargeId,
    })
  }
  await saveSplit(orderId, split, transferId)
}

/** "You're in!" with a login link that opens the cookbook (same token code as login, D23). */
async function sendWelcome(email: string, product: { id: string; title: string; creatorName: string }, locale: Locale) {
  await auth.api.signInMagicLink({
    body: {
      email,
      metadata: {
        next: `/library/${product.id}`,
        purchase: { title: product.title, creator: product.creatorName },
        locale,
      },
    },
    headers: new Headers(),
  })
}

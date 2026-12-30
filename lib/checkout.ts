import 'server-only'
import * as Sentry from '@sentry/nextjs'
import { getTranslations } from 'next-intl/server'
import { auth } from '@/lib/auth'
import { failCheckout, getTransferInput, recordCheckout, saveSplit } from '@/lib/dal/orders'
import { sendEmail } from '@/lib/email'
import { actionEmail } from '@/lib/email/templates/action'
import { productUrl } from '@/lib/links'
import { readCheckout, transferToCreator, type CheckoutFacts } from '@/lib/stripe/checkout'
import { calculateSplit } from '@/lib/stripe/split'

/**
 * Turns a Checkout Session into an order, access and the creator's transfer (DECISIONS D23).
 * Reads the session fresh from Stripe, so it's safe to run for every event, repeated or out of order.
 * Throws when Stripe should retry (the transfer or the fee isn't there yet).
 */
export async function fulfilCheckout(sessionId: string): Promise<void> {
  const facts = await readCheckout(sessionId)
  if (facts.state === 'open') return
  const order = await recordCheckout(facts)
  if (order.needsTransfer) await sendCreatorShare(order.orderId, facts)
  if (order.becamePaid && order.product) {
    // Access already exists; a lost email must not make Stripe resend the event.
    await sendWelcome(order.buyer.email, order.product).catch((error) => Sentry.captureException(error))
  }
}

/** A delayed payment (SEPA) bounced: the order is marked failed and the buyer can try again. */
export async function failDelayedCheckout(sessionId: string): Promise<void> {
  const failed = await failCheckout(sessionId)
  if (failed) await sendPaymentFailed(failed).catch((error) => Sentry.captureException(error))
}

async function sendPaymentFailed(failed: { email: string; title: string; handle: string; slug: string }) {
  const t = await getTranslations({ locale: 'en', namespace: 'email.paymentFailed' })
  await sendEmail({
    to: failed.email,
    subject: t('subject', { title: failed.title }),
    ...actionEmail({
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
async function sendWelcome(email: string, product: { id: string; title: string; creatorName: string }) {
  await auth.api.signInMagicLink({
    body: {
      email,
      metadata: { next: `/library/${product.id}`, purchase: { title: product.title, creator: product.creatorName } },
    },
    headers: new Headers(),
  })
}

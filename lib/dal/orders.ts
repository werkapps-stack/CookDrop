import 'server-only'
import { and, eq, inArray, isNotNull, isNull, ne, notInArray, sql } from 'drizzle-orm'
import { creators, entitlements, orders, products, stripeEvents, user } from '@/db/schema'
import { CHECKOUT_SIGNIN_WINDOW_MS } from '@/lib/config'
import { db } from '@/lib/db'
import { emailLocaleOf } from './locale'
import type { CheckoutFacts } from '@/lib/stripe/checkout'
import type { SubscriptionFacts } from '@/lib/stripe/subscriptions'

/**
 * Orders and access (DECISIONS D23). Only the Stripe webhook writes orders and entitlements; the
 * success page only reads them (spec: no access is created anywhere else).
 */

// ── Checkout ──

/** A cookbook that can be bought right now, with what Checkout needs. */
export async function getBuyableProduct(productId: string) {
  const [row] = await db
    .select({
      id: products.id,
      creatorId: products.creatorId,
      title: products.title,
      slug: products.slug,
      type: products.type,
      interval: products.interval,
      priceCents: products.priceCents,
      currency: products.currency,
      handle: creators.handle,
      creatorUserId: creators.userId,
      payoutStatus: creators.payoutStatus,
    })
    .from(products)
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(and(eq(products.id, productId), eq(products.status, 'published'), eq(creators.status, 'active')))
  return row ?? null
}

export async function getStripeCustomerId(userId: string): Promise<string | null> {
  const [row] = await db.select({ id: user.stripeCustomerId }).from(user).where(eq(user.id, userId))
  return row?.id ?? null
}

// ── Webhook event log (DECISIONS D11) ──

/** Logs an event. Returns false if it was already processed, so the caller can stop. */
export async function beginEvent(id: string, type: string): Promise<boolean> {
  await db.insert(stripeEvents).values({ id, type }).onConflictDoNothing()
  const [row] = await db
    .select({ processedAt: stripeEvents.processedAt })
    .from(stripeEvents)
    .where(eq(stripeEvents.id, id))
  return !row?.processedAt
}

export async function endEvent(id: string, error?: unknown) {
  await db
    .update(stripeEvents)
    .set(
      error === undefined
        ? { processedAt: new Date(), error: null }
        : { error: error instanceof Error ? error.message.slice(0, 500) : 'unknown' },
    )
    .where(eq(stripeEvents.id, id))
}

// ── Fulfilment ──

export type RecordedOrder = {
  orderId: string
  status: 'pending' | 'paid' | 'failed' | 'partially_refunded' | 'refunded' | 'disputed' | 'dispute_lost'
  /** True only for the one call that moved the order to paid: send the welcome email then. */
  becamePaid: boolean
  /** Paid but the creator's share hasn't been sent yet. */
  needsTransfer: boolean
  buyer: { id: string; email: string }
  product: { id: string; title: string; creatorName: string } | null
}

/** Which order a payment belongs to: its Checkout Session, or its invoice for subscriptions (D24). */
export type OrderKey = { sessionId: string } | { invoiceId: string }

const byKey = (key: OrderKey) =>
  'invoiceId' in key ? eq(orders.stripeInvoiceId, key.invoiceId) : eq(orders.stripeCheckoutSessionId, key.sessionId)

function keyOf(facts: CheckoutFacts): OrderKey {
  if (facts.subscriptionId) {
    if (!facts.invoiceId) throw new Error('Subscription payment without an invoice')
    return { invoiceId: facts.invoiceId }
  }
  if (!facts.sessionId) throw new Error('One-off payment without a Checkout Session')
  return { sessionId: facts.sessionId }
}

/**
 * Writes what a payment says, in one transaction: the buyer (found by id or email, or created
 * unverified), the order (once per Checkout Session, or per invoice for subscriptions), and access
 * once it's paid. Safe to repeat and to call for events in any order.
 */
export async function recordCheckout(facts: CheckoutFacts): Promise<RecordedOrder> {
  if (facts.state === 'open') throw new Error('Payment is not complete')
  const key = keyOf(facts)
  return db.transaction(async (tx) => {
    // Buyer: the signed-in user who started Checkout, else the subscription's earlier buyer (the
    // card holder may change their email in the portal), else whoever owns the email they typed.
    const findUser = async (where: ReturnType<typeof eq>) =>
      (await tx.select({ id: user.id, email: user.email }).from(user).where(where))[0]
    let buyer = facts.buyerId ? await findUser(eq(user.id, facts.buyerId)) : undefined
    if (!buyer && facts.subscriptionId) {
      const earlier = tx
        .select({ id: orders.buyerId })
        .from(orders)
        .where(and(eq(orders.stripeSubscriptionId, facts.subscriptionId), isNotNull(orders.buyerId)))
      buyer = await findUser(inArray(user.id, earlier))
    }
    let isNewBuyer = false
    if (!buyer) {
      if (!facts.email) throw new Error('Checkout Session has no email')
      const [created] = await tx
        .insert(user)
        .values({ email: facts.email, emailVerified: false, seenLocale: facts.locale })
        .onConflictDoNothing()
        .returning({ id: user.id, email: user.email })
      isNewBuyer = !!created
      buyer = created ?? (await findUser(eq(user.email, facts.email)))
      if (!buyer) throw new Error('Buyer could not be stored')
    }
    if (facts.customerId) {
      await tx
        .update(user)
        .set({ stripeCustomerId: facts.customerId })
        .where(and(eq(user.id, buyer.id), isNull(user.stripeCustomerId)))
    }

    const [product] = facts.productId
      ? await tx
          .select({
            id: products.id,
            title: products.title,
            creatorId: products.creatorId,
            creatorName: creators.displayName,
          })
          .from(products)
          .innerJoin(creators, eq(creators.id, products.creatorId))
          .where(eq(products.id, facts.productId))
      : []

    await tx
      .insert(orders)
      .values({
        buyerId: buyer.id,
        productId: product?.id ?? null,
        creatorId: product?.creatorId ?? null,
        stripeCheckoutSessionId: facts.sessionId,
        stripeInvoiceId: facts.subscriptionId ? facts.invoiceId : null,
        stripeSubscriptionId: facts.subscriptionId,
        amountSubtotal: facts.amountSubtotal,
        amountDiscount: facts.amountDiscount,
        amountTax: facts.amountTax,
        amountTotal: facts.amountTotal,
        discountCode: facts.discountCode,
        currency: facts.currency,
        buyerCountry: facts.country,
        withdrawalWaiverAt: facts.waiverAt,
        // Only a buyer this purchase created may be signed in by the success page (D23).
        signinUsedAt: isNewBuyer && !facts.isRenewal ? null : new Date(),
        status: 'pending',
      })
      .onConflictDoNothing({ target: 'invoiceId' in key ? orders.stripeInvoiceId : orders.stripeCheckoutSessionId })
    if (facts.subscriptionId && facts.sessionId) {
      // invoice.paid may have stored the first order before the session event arrived.
      await tx
        .update(orders)
        .set({ stripeCheckoutSessionId: facts.sessionId })
        .where(and(byKey(key), isNull(orders.stripeCheckoutSessionId)))
    }

    let becamePaid = false
    if (facts.state === 'paid') {
      const moved = await tx
        .update(orders)
        .set({
          status: 'paid',
          paidAt: new Date(),
          stripePaymentIntentId: facts.paymentIntentId,
          stripeChargeId: facts.chargeId,
          stripeInvoiceId: facts.invoiceId,
          amountTax: facts.amountTax,
          amountTotal: facts.amountTotal,
        })
        .where(and(byKey(key), eq(orders.status, 'pending')))
        .returning({ id: orders.id })
      becamePaid = moved.length > 0
    }

    const [order] = await tx
      .select({
        id: orders.id,
        status: orders.status,
        transferId: orders.stripeTransferId,
        productId: orders.productId,
      })
      .from(orders)
      .where(byKey(key))
    if (!order) throw new Error('Order could not be stored')

    // Only the call that made the order paid grants access, so a late repeat can't reopen access
    // that was taken away since. Buying again after access ended reopens it.
    if (becamePaid && order.productId) {
      await tx
        .insert(entitlements)
        .values({
          buyerId: buyer.id,
          productId: order.productId,
          sourceOrderId: order.id,
          stripeSubscriptionId: facts.subscriptionId,
          currentPeriodEnd: facts.periodEnd,
        })
        .onConflictDoUpdate({
          target: [entitlements.buyerId, entitlements.productId],
          set: {
            status: 'active',
            sourceOrderId: order.id,
            stripeSubscriptionId: facts.subscriptionId,
            // Invoices may arrive out of order: keep the latest paid period.
            currentPeriodEnd: facts.periodEnd
              ? sql`greatest(${entitlements.currentPeriodEnd}, ${facts.periodEnd.toISOString()}::timestamptz)`
              : null,
          },
        })
    }

    return {
      orderId: order.id,
      status: order.status,
      becamePaid,
      // A refund or dispute may land before the share went out; it is then sent and settled.
      needsTransfer: SHARE_OWED.has(order.status) && !order.transferId,
      buyer,
      product: product ? { id: product.id, title: product.title, creatorName: product.creatorName } : null,
    }
  })
}

/** Paid orders whose creator is owed a share (a refund or dispute may already have reduced it). */
const SHARE_OWED = new Set<RecordedOrder['status']>(['paid', 'partially_refunded', 'disputed'])

/** A delayed payment (SEPA) or a first subscription payment failed. Returns who to tell, once. */
export async function failCheckout(key: OrderKey) {
  const [row] = await db
    .update(orders)
    .set({ status: 'failed' })
    .where(and(byKey(key), eq(orders.status, 'pending')))
    .returning({ buyerId: orders.buyerId, productId: orders.productId })
  if (!row?.buyerId || !row.productId) return null
  const [info] = await db
    .select({
      email: user.email,
      locale: emailLocaleOf(user),
      title: products.title,
      slug: products.slug,
      handle: creators.handle,
    })
    .from(user)
    .innerJoin(products, eq(products.id, row.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(eq(user.id, row.buyerId))
  return info ?? null
}

/**
 * Mirrors a subscription's state on the buyer's access (spec: `customer.subscription.*`). Past due
 * keeps access while Stripe retries the card; Stripe then cancels it. Revoked access (refund,
 * lost dispute) stays revoked.
 */
export async function syncSubscriptionAccess(sub: SubscriptionFacts) {
  const status =
    sub.status === 'active' || sub.status === 'trialing'
      ? 'active'
      : sub.status === 'past_due'
        ? 'past_due'
        : 'canceled' // canceled, unpaid, paused, incomplete(_expired)
  await db
    .update(entitlements)
    .set({ status, currentPeriodEnd: sub.periodEnd })
    .where(and(eq(entitlements.stripeSubscriptionId, sub.id), ne(entitlements.status, 'revoked')))
}

/** Who to tell that a renewal failed. */
export async function getSubscriptionBuyer(subscriptionId: string) {
  const [row] = await db
    .select({ email: user.email, locale: emailLocaleOf(user), title: products.title })
    .from(entitlements)
    .innerJoin(user, eq(user.id, entitlements.buyerId))
    .innerJoin(products, eq(products.id, entitlements.productId))
    .where(eq(entitlements.stripeSubscriptionId, subscriptionId))
  return row ?? null
}

/** Who to tell about a sale and what to say: null when the creator turned "New sale" off or is gone (D29). */
export async function getSaleNotice(orderId: string) {
  const [row] = await db
    .select({
      email: user.email,
      locale: emailLocaleOf(user),
      title: products.title,
      amountTotal: orders.amountTotal,
      currency: orders.currency,
    })
    .from(orders)
    .innerJoin(creators, eq(creators.id, orders.creatorId))
    .innerJoin(user, eq(user.id, creators.userId))
    .innerJoin(products, eq(products.id, orders.productId))
    .where(and(eq(orders.id, orderId), eq(creators.notifyOnSale, true)))
  return row ?? null
}

/** What sending the creator's share needs. Null when the creator is gone (nothing to send to). */
export async function getTransferInput(orderId: string) {
  const [row] = await db
    .select({
      amountTotal: orders.amountTotal,
      amountTax: orders.amountTax,
      currency: orders.currency,
      chargeId: orders.stripeChargeId,
      feeBps: creators.feeBps,
      accountId: creators.stripeAccountId,
    })
    .from(orders)
    .innerJoin(creators, eq(creators.id, orders.creatorId))
    .where(eq(orders.id, orderId))
  return row ?? null
}

export async function saveSplit(
  orderId: string,
  split: { stripeFee: number; platformFee: number; creatorAmount: number },
  transferId: string | null,
) {
  await db
    .update(orders)
    .set({
      stripeFeeAmount: split.stripeFee,
      platformFeeAmount: split.platformFee,
      creatorAmount: split.creatorAmount,
      stripeTransferId: transferId,
    })
    .where(eq(orders.id, orderId))
}

// ── Refunds and disputes (DECISIONS D26) ──

/** The order a charge paid for, with what settling the creator's share needs. */
export async function getOrderForCharge(chargeId: string) {
  const [row] = await db
    .select({
      id: orders.id,
      status: orders.status,
      amountTotal: orders.amountTotal,
      creatorAmount: orders.creatorAmount,
      transferId: orders.stripeTransferId,
      currency: orders.currency,
      subscriptionId: orders.stripeSubscriptionId,
      accountId: creators.stripeAccountId,
    })
    .from(orders)
    .leftJoin(creators, eq(creators.id, orders.creatorId))
    .where(eq(orders.stripeChargeId, chargeId))
  return row ?? null
}

/**
 * Writes what Stripe says about a paid order's charge. A full refund or a lost dispute ends the
 * access this order gave (a newer purchase has moved `source_order_id` on, so it stays). Returns
 * the subscription to cancel when that access came from one.
 */
export async function recordChargeState(
  orderId: string,
  state: { refunded: number; status: 'paid' | 'partially_refunded' | 'refunded' | 'disputed' | 'dispute_lost' },
): Promise<{ cancelSubscription: string | null }> {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({ amountRefunded: state.refunded, status: state.status })
      .where(and(eq(orders.id, orderId), notInArray(orders.status, ['pending', 'failed'])))
      .returning({ id: orders.id })
    if (!order || (state.status !== 'refunded' && state.status !== 'dispute_lost')) {
      return { cancelSubscription: null }
    }
    await tx.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.sourceOrderId, orderId))
    // Returned on every repeat too, so a cancel that failed is tried again (canceling twice is fine).
    const [revoked] = await tx
      .select({ subscriptionId: entitlements.stripeSubscriptionId })
      .from(entitlements)
      .where(eq(entitlements.sourceOrderId, orderId))
    return { cancelSubscription: revoked?.subscriptionId ?? null }
  })
}

export async function saveCreatorReversed(orderId: string, amount: number) {
  await db.update(orders).set({ creatorAmountReversed: amount }).where(eq(orders.id, orderId))
}

/** Who to tell when a dispute opens (spec: "alert admin"). */
export async function listAdmins() {
  return db
    .select({ email: user.email, locale: emailLocaleOf(user) })
    .from(user)
    .where(eq(user.role, 'admin'))
}

// ── Success page ──

/** The order behind a Checkout Session, as the success page shows it. */
export async function getCheckoutResult(sessionId: string) {
  const [row] = await db
    .select({
      status: orders.status,
      buyerId: orders.buyerId,
      productId: orders.productId,
      productTitle: products.title,
      canSignIn: sql<boolean>`${orders.signinUsedAt} is null and ${inSigninWindow} and not ${user.emailVerified}`,
    })
    .from(orders)
    .leftJoin(products, eq(products.id, orders.productId))
    .leftJoin(user, eq(user.id, orders.buyerId))
    .where(eq(orders.stripeCheckoutSessionId, sessionId))
  return row ?? null
}

/** Paid recently enough for the one-time sign-in. The database clock, so pages never read the time. */
const inSigninWindow = sql`${orders.createdAt} > now() - ${CHECKOUT_SIGNIN_WINDOW_MS / 1000}::int * interval '1 second'`

/**
 * Uses up the success page's one sign-in. Returns the buyer to sign in, or null when the order
 * isn't paid, is too old, was used already, or the account existed before this purchase.
 */
export async function claimCheckoutSignIn(
  sessionId: string,
): Promise<{ buyerId: string; productId: string | null } | null> {
  const unverified = db.select({ id: user.id }).from(user).where(eq(user.emailVerified, false))
  const [row] = await db
    .update(orders)
    .set({ signinUsedAt: new Date() })
    .where(
      and(
        eq(orders.stripeCheckoutSessionId, sessionId),
        eq(orders.status, 'paid'),
        isNull(orders.signinUsedAt),
        inSigninWindow,
        inArray(orders.buyerId, unverified),
      ),
    )
    .returning({ buyerId: orders.buyerId, productId: orders.productId })
  return row?.buyerId ? { buyerId: row.buyerId, productId: row.productId } : null
}

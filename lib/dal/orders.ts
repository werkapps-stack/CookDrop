import 'server-only'
import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import { creators, entitlements, orders, products, stripeEvents, user } from '@/db/schema'
import { CHECKOUT_SIGNIN_WINDOW_MS } from '@/lib/config'
import { db } from '@/lib/db'
import type { CheckoutFacts } from '@/lib/stripe/checkout'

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

/** True when the user can already open this product. */
export async function hasEntitlement(userId: string, productId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: entitlements.id })
    .from(entitlements)
    .where(
      and(eq(entitlements.buyerId, userId), eq(entitlements.productId, productId), eq(entitlements.status, 'active')),
    )
  return !!row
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

/**
 * Writes what a Checkout Session says, in one transaction: the buyer (found by id or email, or
 * created unverified), the order (once per session), and access once it's paid. Safe to repeat and
 * to call for events in any order.
 */
export async function recordCheckout(facts: CheckoutFacts): Promise<RecordedOrder> {
  if (facts.state === 'open') throw new Error('Checkout Session is not complete')
  return db.transaction(async (tx) => {
    // Buyer: the signed-in user who started Checkout, else whoever owns the email they typed.
    let buyer = facts.buyerId
      ? (await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.id, facts.buyerId)))[0]
      : undefined
    let isNewBuyer = false
    if (!buyer) {
      if (!facts.email) throw new Error('Checkout Session has no email')
      const [created] = await tx
        .insert(user)
        .values({ email: facts.email, emailVerified: false })
        .onConflictDoNothing()
        .returning({ id: user.id, email: user.email })
      isNewBuyer = !!created
      buyer =
        created ??
        (await tx.select({ id: user.id, email: user.email }).from(user).where(eq(user.email, facts.email)))[0]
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
        amountSubtotal: facts.amountSubtotal,
        amountDiscount: facts.amountDiscount,
        amountTax: facts.amountTax,
        amountTotal: facts.amountTotal,
        currency: facts.currency,
        buyerCountry: facts.country,
        withdrawalWaiverAt: facts.waiverAt,
        // Only a buyer this purchase created may be signed in by the success page (D23).
        signinUsedAt: isNewBuyer ? null : new Date(),
        status: 'pending',
      })
      .onConflictDoNothing({ target: orders.stripeCheckoutSessionId })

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
        .where(and(eq(orders.stripeCheckoutSessionId, facts.sessionId), eq(orders.status, 'pending')))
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
      .where(eq(orders.stripeCheckoutSessionId, facts.sessionId))
    if (!order) throw new Error('Order could not be stored')

    if (order.status === 'paid' && order.productId) {
      await tx
        .insert(entitlements)
        .values({ buyerId: buyer.id, productId: order.productId, sourceOrderId: order.id })
        .onConflictDoNothing({ target: [entitlements.buyerId, entitlements.productId] })
    }

    return {
      orderId: order.id,
      status: order.status,
      becamePaid,
      needsTransfer: order.status === 'paid' && !order.transferId,
      buyer,
      product: product ? { id: product.id, title: product.title, creatorName: product.creatorName } : null,
    }
  })
}

/** A delayed payment (SEPA) failed. Returns who to tell, once. */
export async function failCheckout(sessionId: string) {
  const [row] = await db
    .update(orders)
    .set({ status: 'failed' })
    .where(and(eq(orders.stripeCheckoutSessionId, sessionId), eq(orders.status, 'pending')))
    .returning({ buyerId: orders.buyerId, productId: orders.productId })
  if (!row?.buyerId || !row.productId) return null
  const [info] = await db
    .select({ email: user.email, title: products.title, slug: products.slug, handle: creators.handle })
    .from(user)
    .innerJoin(products, eq(products.id, row.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(eq(user.id, row.buyerId))
  return info ?? null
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

// ── Success page ──

/** The order behind a Checkout Session, as the success page shows it. */
export async function getCheckoutResult(sessionId: string) {
  const [row] = await db
    .select({
      status: orders.status,
      buyerId: orders.buyerId,
      productId: orders.productId,
      productTitle: products.title,
      canSignIn: sql<boolean>`${orders.signinUsedAt} is null and ${orders.createdAt} > ${signinCutoff().toISOString()}::timestamptz and not ${user.emailVerified}`,
    })
    .from(orders)
    .leftJoin(products, eq(products.id, orders.productId))
    .leftJoin(user, eq(user.id, orders.buyerId))
    .where(eq(orders.stripeCheckoutSessionId, sessionId))
  return row ?? null
}

const signinCutoff = () => new Date(Date.now() - CHECKOUT_SIGNIN_WINDOW_MS)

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
        gt(orders.createdAt, signinCutoff()),
        inArray(orders.buyerId, unverified),
      ),
    )
    .returning({ buyerId: orders.buyerId, productId: orders.productId })
  return row?.buyerId ? { buyerId: row.buyerId, productId: row.productId } : null
}

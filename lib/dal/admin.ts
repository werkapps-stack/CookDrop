import 'server-only'
import { and, desc, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { contentReports, creators, orders, productRecipes, products, recipeOpens, reviews, user } from '@/db/schema'
import { db } from '@/lib/db'
import type { OrderFilters } from '@/lib/schemas/admin'
import type { Viewer } from './viewer'

/**
 * The admin panel's data (DECISIONS D26). Pages check `requireAdmin()`; every function here checks
 * the role again, so no other caller can reach it by mistake.
 */

function assertAdmin(viewer: Viewer) {
  if (viewer.role !== 'admin') throw new Error('Admins only')
}

const total = (column: SQL | AnyPgColumn) => sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number)

/**
 * Money per currency over every paid order. `kept` is what should stay in the platform's Stripe
 * balance (tax to remit included), before dispute fees: compare it with the Stripe Dashboard.
 */
export async function getRevenue(admin: Viewer) {
  assertAdmin(admin)
  const creatorNet = sql`${orders.creatorAmount} - ${orders.creatorAmountReversed}`
  const [money, statuses] = await Promise.all([
    db
      .select({
        currency: orders.currency,
        orders: sql<number>`count(*)`.mapWith(Number),
        gross: total(orders.amountTotal),
        tax: total(orders.amountTax),
        refunded: total(orders.amountRefunded),
        stripeFees: total(orders.stripeFeeAmount),
        platformFees: total(orders.platformFeeAmount),
        creatorNet: total(creatorNet),
        kept: total(
          sql`${orders.amountTotal} - ${orders.amountRefunded} - ${orders.stripeFeeAmount} - (${creatorNet})`,
        ),
      })
      .from(orders)
      .where(isNotNull(orders.paidAt))
      .groupBy(orders.currency)
      .orderBy(orders.currency),
    db
      .select({ status: orders.status, count: sql<number>`count(*)`.mapWith(Number) })
      .from(orders)
      .groupBy(orders.status),
  ])
  return { money, statuses }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** What the search box matches: an order id, any Stripe id we store, a buyer's email, or a handle. */
function searchCondition(q: string): SQL {
  if (UUID.test(q)) return eq(orders.id, q)
  const byPrefix = {
    ch: orders.stripeChargeId,
    py: orders.stripeChargeId,
    pi: orders.stripePaymentIntentId,
    cs: orders.stripeCheckoutSessionId,
    in: orders.stripeInvoiceId,
    sub: orders.stripeSubscriptionId,
    tr: orders.stripeTransferId,
  }[q.split('_')[0] ?? '']
  if (byPrefix && q.includes('_')) return eq(byPrefix, q)
  if (q.startsWith('@')) return eq(creators.handle, q.slice(1))
  if (q.includes('@')) return eq(user.email, q)
  return eq(creators.handle, q)
}

export const ORDER_PAGE_SIZE = 50

/** The latest orders, newest first, filtered by status and the search box. */
export async function listOrders(admin: Viewer, filters: OrderFilters) {
  assertAdmin(admin)
  return db
    .select({
      id: orders.id,
      createdAt: orders.createdAt,
      status: orders.status,
      amountTotal: orders.amountTotal,
      amountRefunded: orders.amountRefunded,
      currency: orders.currency,
      buyerCountry: orders.buyerCountry,
      productTitle: products.title,
      handle: creators.handle,
      buyerEmail: user.email,
    })
    .from(orders)
    .leftJoin(products, eq(products.id, orders.productId))
    .leftJoin(creators, eq(creators.id, orders.creatorId))
    .leftJoin(user, eq(user.id, orders.buyerId))
    .where(
      and(
        filters.status ? eq(orders.status, filters.status) : undefined,
        filters.q ? searchCondition(filters.q) : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(ORDER_PAGE_SIZE)
}

/**
 * One order with what deciding a refund needs (spec policy: within 14 days of payment and fewer
 * than 3 of the product's recipes opened).
 */
export async function getOrderDetail(admin: Viewer, orderId: string) {
  assertAdmin(admin)
  const productRecipeIds = db
    .select({ id: productRecipes.recipeId })
    .from(productRecipes)
    .where(eq(productRecipes.productId, orders.productId))
  const [row] = await db
    .select({
      order: orders,
      productTitle: products.title,
      productType: products.type,
      handle: creators.handle,
      creatorName: creators.displayName,
      buyerEmail: user.email,
      withinRefundWindow: sql<boolean>`${orders.paidAt} > now() - interval '14 days'`,
      recipesOpened: sql<number>`(
        select count(*) from ${recipeOpens}
        where ${recipeOpens.buyerId} = ${orders.buyerId} and ${inArray(recipeOpens.recipeId, productRecipeIds)}
      )`.mapWith(Number),
    })
    .from(orders)
    .leftJoin(products, eq(products.id, orders.productId))
    .leftJoin(creators, eq(creators.id, orders.creatorId))
    .leftJoin(user, eq(user.id, orders.buyerId))
    .where(eq(orders.id, orderId))
  return row ?? null
}

/** Orders that can still be refunded: paid, with a charge, and not all of it back yet. */
export async function getRefundableOrder(admin: Viewer, orderId: string) {
  assertAdmin(admin)
  const [row] = await db
    .select({
      id: orders.id,
      chargeId: orders.stripeChargeId,
      amountTotal: orders.amountTotal,
      amountRefunded: orders.amountRefunded,
    })
    .from(orders)
    .where(
      and(
        eq(orders.id, orderId),
        inArray(orders.status, ['paid', 'partially_refunded']),
        isNotNull(orders.stripeChargeId),
      ),
    )
  return row?.chargeId && row.amountRefunded < row.amountTotal ? { ...row, chargeId: row.chargeId } : null
}

export async function listCreators(admin: Viewer) {
  assertAdmin(admin)
  return db
    .select({
      id: creators.id,
      handle: creators.handle,
      displayName: creators.displayName,
      email: user.email,
      status: creators.status,
      payoutStatus: creators.payoutStatus,
      feeBps: creators.feeBps,
      createdAt: creators.createdAt,
      sales: sql<number>`(
        select count(*) from ${orders} where ${orders.creatorId} = ${creators.id} and ${orders.paidAt} is not null
      )`.mapWith(Number),
    })
    .from(creators)
    .innerJoin(user, eq(user.id, creators.userId))
    .orderBy(desc(creators.createdAt))
}

/** Suspending hides the storefront and stops sales; buyers keep what they bought. Returns the handle. */
export async function setCreatorStatus(
  admin: Viewer,
  creatorId: string,
  status: 'active' | 'suspended',
): Promise<string | null> {
  assertAdmin(admin)
  const [row] = await db
    .update(creators)
    .set({ status })
    .where(eq(creators.id, creatorId))
    .returning({ handle: creators.handle })
  return row?.handle ?? null
}

/** The platform fee applies to sales from now on; past orders keep the split they were paid with. */
export async function setCreatorFee(admin: Viewer, creatorId: string, feeBps: number): Promise<boolean> {
  assertAdmin(admin)
  const rows = await db
    .update(creators)
    .set({ feeBps })
    .where(eq(creators.id, creatorId))
    .returning({ id: creators.id })
  return rows.length > 0
}

// ── Content reports (DECISIONS D27) ──

/** Open reports first, oldest first, so nothing waits forever; then the latest closed ones. */
export async function listReports(admin: Viewer) {
  assertAdmin(admin)
  return db
    .select()
    .from(contentReports)
    .orderBy(
      sql`${contentReports.status} <> 'open'`,
      sql`case when ${contentReports.status} = 'open' then ${contentReports.createdAt} end asc`,
      desc(contentReports.createdAt),
    )
    .limit(100)
}

export async function countOpenReports(admin: Viewer): Promise<number> {
  assertAdmin(admin)
  const [row] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(contentReports)
    .where(eq(contentReports.status, 'open'))
  return row?.count ?? 0
}

/** Marks a report handled (the content was removed or the creator suspended) or dismissed. */
export async function closeReport(admin: Viewer, reportId: string, status: 'resolved' | 'dismissed') {
  assertAdmin(admin)
  await db
    .update(contentReports)
    .set({ status, closedAt: new Date() })
    .where(and(eq(contentReports.id, reportId), eq(contentReports.status, 'open')))
}

// ── Reviews (DECISIONS D29) ──

/** The latest 100 reviews, with where they are and who wrote them. */
export async function listReviews(admin: Viewer) {
  assertAdmin(admin)
  return db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      body: reviews.body,
      creatorReply: reviews.creatorReply,
      isHidden: reviews.isHidden,
      createdAt: reviews.createdAt,
      productTitle: products.title,
      productSlug: products.slug,
      handle: creators.handle,
      buyerEmail: user.email,
    })
    .from(reviews)
    .innerJoin(products, eq(products.id, reviews.productId))
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .innerJoin(user, eq(user.id, reviews.buyerId))
    .orderBy(desc(reviews.createdAt))
    .limit(100)
}

/** Hides a review or shows it again. Returns its product (for the cache tag), or null. */
export async function setReviewHidden(admin: Viewer, reviewId: string, hidden: boolean): Promise<string | null> {
  assertAdmin(admin)
  const [row] = await db
    .update(reviews)
    .set({ isHidden: hidden })
    .where(eq(reviews.id, reviewId))
    .returning({ productId: reviews.productId })
  return row?.productId ?? null
}

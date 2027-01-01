import 'server-only'
import { and, desc, eq, gt, gte, inArray, isNotNull, sql } from 'drizzle-orm'
import { creators, entitlements, orders, productStats, products, recipeOpens, recipes } from '@/db/schema'
import { TIME_ZONE } from '@/lib/config'
import { db } from '@/lib/db'
import type { Owner } from './owner'

/**
 * The creator's sales dashboard (spec: "Creator sales dashboard"; DECISIONS D28). A sale is an
 * order that was paid, dated by `paid_at` in Berlin days. Gross = total − refunded; earnings =
 * what the creator was sent minus what was taken back after refunds and disputes.
 */

export const SOLD_STATUSES = ['paid', 'partially_refunded', 'refunded', 'disputed', 'dispute_lost'] as const

const sold = (owner: Owner) => and(eq(orders.creatorId, owner.id), inArray(orders.status, SOLD_STATUSES))
const gross = sql`${orders.amountTotal} - ${orders.amountRefunded}`
const earnings = sql`${orders.creatorAmount} - ${orders.creatorAmountReversed}`
/** Midnight in Berlin, `daysAgo` days before today. */
const dayStart = (daysAgo: number) =>
  sql`(date_trunc('day', now() at time zone ${TIME_ZONE}) - make_interval(days => ${daysAgo}::int)) at time zone ${TIME_ZONE}`

export const PERIODS = { today: 0, week: 6, month: 29 } as const
export type Period = keyof typeof PERIODS | 'all'
export type Totals = { sales: number; gross: number; earnings: number }

function totalsSince(since: ReturnType<typeof dayStart> | null) {
  const when = since ? sql` filter (where ${orders.paidAt} >= ${since})` : sql``
  return {
    sales: sql<number>`count(*)${when}`.mapWith(Number),
    gross: sql<number>`coalesce(sum(${gross})${when}, 0)`.mapWith(Number),
    earnings: sql<number>`coalesce(sum(${earnings})${when}, 0)`.mapWith(Number),
  }
}

/** Totals per currency for today, the last 7 and 30 days (today included) and all time. */
export async function getSalesSummary(owner: Owner) {
  const rows = await db
    .select({
      currency: orders.currency,
      today: totalsSince(dayStart(PERIODS.today)),
      week: totalsSince(dayStart(PERIODS.week)),
      month: totalsSince(dayStart(PERIODS.month)),
      all: totalsSince(null),
    })
    .from(orders)
    .where(sold(owner))
    .groupBy(orders.currency)
    .orderBy(desc(sql`sum(${gross})`))
  return rows satisfies Array<{ currency: string } & Record<Period, Totals>>
}

/** Subscribers whose access is open right now. */
export async function countActiveSubscribers(owner: Owner): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(entitlements)
    .innerJoin(products, eq(products.id, entitlements.productId))
    .where(
      and(
        eq(products.creatorId, owner.id),
        isNotNull(entitlements.stripeSubscriptionId),
        inArray(entitlements.status, ['active', 'past_due']),
        gt(entitlements.currentPeriodEnd, sql`now()`),
      ),
    )
  return row?.n ?? 0
}

/** Earnings per Berlin day for the last 30 days (oldest first, days without sales as 0). */
export async function getDailyEarnings(owner: Owner, currency: string) {
  const days = sql`generate_series(
    (now() at time zone ${TIME_ZONE})::date - ${PERIODS.month}::int, (now() at time zone ${TIME_ZONE})::date, interval '1 day'
  )`
  const perDay = db
    .select({
      day: sql<string>`(${orders.paidAt} at time zone ${TIME_ZONE})::date`.as('day'),
      earnings: sql<number>`sum(${earnings})`.as('earnings'),
    })
    .from(orders)
    .where(and(sold(owner), eq(orders.currency, currency), gte(orders.paidAt, dayStart(PERIODS.month))))
    .groupBy(sql`1`)
    .as('per_day')
  const rows = await db.execute<{ day: string; earnings: string }>(sql`
    select to_char(d, 'YYYY-MM-DD') as day, coalesce(${perDay.earnings}, 0) as earnings
    from ${days} as d left join ${perDay} on ${perDay.day} = d::date
    order by d`)
  return rows.map((r) => ({ day: r.day, earnings: Number(r.earnings) }))
}

/** Sales, newest first, without buyer details beyond the country (needed for VAT). */
export async function listSales(owner: Owner, limit: number) {
  return db
    .select({
      id: orders.id,
      paidAt: orders.paidAt,
      productTitle: products.title,
      buyerCountry: orders.buyerCountry,
      currency: orders.currency,
      amountTotal: orders.amountTotal,
      amountTax: orders.amountTax,
      amountDiscount: orders.amountDiscount,
      discountCode: orders.discountCode,
      platformFee: orders.platformFeeAmount,
      stripeFee: orders.stripeFeeAmount,
      refunded: orders.amountRefunded,
      earnings: sql<number>`${earnings}`.mapWith(Number),
      status: orders.status,
    })
    .from(orders)
    .leftJoin(products, eq(products.id, orders.productId))
    .where(sold(owner))
    .orderBy(desc(orders.paidAt))
    .limit(limit)
}

/** The creator's recipes most buyers have opened. */
export async function getTopRecipes(owner: Owner, limit: number) {
  return db
    .select({ id: recipes.id, title: recipes.title, buyers: sql<number>`count(*)`.mapWith(Number) })
    .from(recipeOpens)
    .innerJoin(recipes, eq(recipes.id, recipeOpens.recipeId))
    .where(eq(recipes.creatorId, owner.id))
    .groupBy(recipes.id)
    .orderBy(desc(sql`count(*)`), recipes.title)
    .limit(limit)
}

/**
 * Views → checkouts → sales per product over the last 30 days. A sale here is a first purchase
 * (orders with a Checkout Session), not a subscription renewal.
 */
export async function getFunnel(owner: Owner) {
  const since = sql`(now() at time zone ${TIME_ZONE})::date - ${PERIODS.month}::int`
  const stats = db
    .select({
      productId: productStats.productId,
      views: sql<number>`sum(${productStats.views})`.as('views'),
      checkouts: sql<number>`sum(${productStats.checkouts})`.as('checkouts'),
    })
    .from(productStats)
    .where(gte(productStats.day, since))
    .groupBy(productStats.productId)
    .as('stats')
  const sales = db
    .select({ productId: orders.productId, sales: sql<number>`count(*)`.as('sales') })
    .from(orders)
    .where(and(sold(owner), isNotNull(orders.stripeCheckoutSessionId), gte(orders.paidAt, dayStart(PERIODS.month))))
    .groupBy(orders.productId)
    .as('sales')
  return db
    .select({
      id: products.id,
      title: products.title,
      views: sql<number>`coalesce(${stats.views}, 0)`.mapWith(Number),
      checkouts: sql<number>`coalesce(${stats.checkouts}, 0)`.mapWith(Number),
      sales: sql<number>`coalesce(${sales.sales}, 0)`.mapWith(Number),
    })
    .from(products)
    .leftJoin(stats, eq(stats.productId, products.id))
    .leftJoin(sales, eq(sales.productId, products.id))
    .where(and(eq(products.creatorId, owner.id), sql`(${products.status} = 'published' or ${stats.views} > 0)`))
    .orderBy(desc(sql`coalesce(${stats.views}, 0)`), products.title)
}

/** Adds one to today's (Berlin) view or checkout counter of a product. */
export async function countProductEvent(productId: string, event: 'views' | 'checkouts'): Promise<void> {
  const today = sql`(now() at time zone ${TIME_ZONE})::date`
  await db
    .insert(productStats)
    .values({ productId, day: today, [event]: 1 })
    .onConflictDoUpdate({
      target: [productStats.productId, productStats.day],
      set: { [event]: sql`${productStats[event]} + 1` },
    })
}

/** The "New sale" email switch (DECISIONS D29). */
export async function setSaleEmails(owner: Owner, on: boolean) {
  await db.update(creators).set({ notifyOnSale: on }).where(eq(creators.id, owner.id))
}

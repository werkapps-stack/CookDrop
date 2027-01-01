import { and, eq, inArray, sql } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { discountCodes, entitlements, orders, productStats, recipeOpens, user } from '@/db/schema'
import { createCode, deactivateCode, findOffer, listOwnCodes } from '@/lib/dal/discounts'
import {
  countActiveSubscribers,
  countProductEvent,
  getDailyEarnings,
  getFunnel,
  getSalesSummary,
  getTopRecipes,
  listSales,
  SOLD_STATUSES,
} from '@/lib/dal/sales'
import { db } from '@/lib/db'
import { discountCodeSchema } from '@/lib/schemas/discount'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 14)
const DAY = 86_400_000

function stripeCalls() {
  return {
    makeCoupon: vi.fn(async ({ id }: { id: string }) => `coupon_${id.slice(0, 8)}`),
    dropCoupon: vi.fn(async () => {}),
  }
}

const input = (fields: Record<string, string>) =>
  discountCodeSchema.parse({ percentOff: '20', productId: 'all', maxRedemptions: '', expiresOn: '', ...fields })

async function shop(priceCents = 1900) {
  const creator = await makeCreator()
  const recipe = await makeRecipe(creator.id)
  const product = await makeProduct(creator.id, [{ recipeId: recipe.id }], { priceCents })
  return { creator, recipe, product }
}

async function buyer() {
  const [row] = await db
    .insert(user)
    .values({ email: `b-${uid()}@test.cookdrop.app` })
    .returning({ id: user.id })
  return row!.id
}

/** A paid order; amounts default to the spec example (€19 in Germany). */
async function order(
  creatorId: string,
  productId: string,
  overrides: Partial<typeof orders.$inferInsert> = {},
): Promise<typeof orders.$inferSelect> {
  const [row] = await db
    .insert(orders)
    .values({
      buyerId: await buyer(),
      productId,
      creatorId,
      stripeCheckoutSessionId: `cs_test_${uid()}`,
      stripeChargeId: `ch_${uid()}`,
      amountSubtotal: 1900,
      amountTax: 303,
      amountTotal: 1900,
      stripeFeeAmount: 50,
      platformFeeAmount: 160,
      creatorAmount: 1387,
      currency: 'eur',
      status: 'paid',
      paidAt: new Date(),
      ...overrides,
    })
    .returning()
  return row!
}

describe('discount codes', () => {
  it('creates a code in capitals with its coupon, one active code per text and creator', async () => {
    const { creator, product } = await shop()
    const calls = stripeCalls()
    expect(await createCode(creator, input({ code: 'marie20' }), calls)).toEqual({ ok: true })
    const [saved] = await db.select().from(discountCodes).where(eq(discountCodes.creatorId, creator.id))
    expect(saved).toMatchObject({ code: 'MARIE20', percentOff: 20, productId: null, active: true })
    expect(calls.makeCoupon).toHaveBeenCalledWith(expect.objectContaining({ id: saved!.id, code: 'MARIE20' }))
    expect(saved!.stripeCouponId).toBe(`coupon_${saved!.id.slice(0, 8)}`)

    // Same text in other letters: taken, and no coupon is made.
    const again = stripeCalls()
    expect(await createCode(creator, input({ code: 'Marie20' }), again)).toEqual({ ok: false, error: 'codeTaken' })
    expect(again.makeCoupon).not.toHaveBeenCalled()

    // Another creator may use the same text; a stopped code's text can be used again.
    const other = await shop()
    expect(await createCode(other.creator, input({ code: 'MARIE20' }), stripeCalls())).toEqual({ ok: true })
    expect(await deactivateCode(creator, saved!.id)).toBe(saved!.stripeCouponId)
    expect(await createCode(creator, input({ code: 'MARIE20', productId: product.id }), stripeCalls())).toEqual({
      ok: true,
    })
  })

  it("refuses another creator's product and lets only the owner stop a code", async () => {
    const mine = await shop()
    const theirs = await shop()
    const calls = stripeCalls()
    expect(await createCode(mine.creator, input({ code: 'NOPE', productId: theirs.product.id }), calls)).toEqual({
      ok: false,
      error: 'notFound',
    })
    expect(calls.makeCoupon).not.toHaveBeenCalled()

    await createCode(mine.creator, input({ code: 'MINE' }), stripeCalls())
    const [code] = await listOwnCodes(mine.creator)
    expect(await deactivateCode(theirs.creator, code!.id)).toBeNull()
    expect((await listOwnCodes(mine.creator))[0]!.active).toBe(true)
    expect(await listOwnCodes(theirs.creator)).toEqual([])
  })

  it('deletes the new coupon when the text was taken meanwhile', async () => {
    const { creator } = await shop()
    const calls = stripeCalls()
    calls.makeCoupon.mockImplementationOnce(async ({ id }) => {
      // Another request stores the same code between our check and our insert.
      await db
        .insert(discountCodes)
        .values({ creatorId: creator.id, code: 'RACE', percentOff: 10, stripeCouponId: 'c_x' })
      return `coupon_${id}`
    })
    expect(await createCode(creator, input({ code: 'RACE' }), calls)).toEqual({ ok: false, error: 'codeTaken' })
    expect(calls.dropCoupon).toHaveBeenCalledOnce()
  })

  it('offers a code only while it works on that product', async () => {
    const { creator, product } = await shop()
    const other = await makeProduct(creator.id, [])
    const stranger = await shop()
    await createCode(creator, input({ code: 'ALL10', percentOff: '10' }), stripeCalls())
    await createCode(creator, input({ code: 'ONE', productId: product.id }), stripeCalls())

    expect(await findOffer(product, 'all10')).toMatchObject({ code: 'ALL10', percentOff: 10 })
    expect(await findOffer(other, 'ALL10')).toMatchObject({ code: 'ALL10' })
    expect(await findOffer(product, 'ONE')).toMatchObject({ code: 'ONE' })
    expect(await findOffer(other, 'ONE')).toBeNull() // another product
    expect(await findOffer(stranger.product, 'ALL10')).toBeNull() // another creator
    expect(await findOffer(product, undefined)).toBeNull()
    expect(await findOffer(product, 'NOTHING')).toBeNull()

    await db
      .update(discountCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(discountCodes.code, 'ONE'))
    expect(await findOffer(product, 'ONE')).toBeNull() // expired
    const [all10] = await listOwnCodes(creator).then((codes) => codes.filter((c) => c.code === 'ALL10'))
    await deactivateCode(creator, all10!.id)
    expect(await findOffer(product, 'ALL10')).toBeNull() // stopped
  })

  it('stops a code once it is used up, counting only its own paid uses', async () => {
    const { creator, product } = await shop()
    // An old order with the same text, from before this code existed.
    await order(creator.id, product.id, { discountCode: 'TWICE', paidAt: new Date(Date.now() - DAY) })
    await createCode(creator, input({ code: 'TWICE', maxRedemptions: '2' }), stripeCalls())
    await order(creator.id, product.id, { discountCode: 'TWICE' })
    await order(creator.id, product.id, { discountCode: 'TWICE', status: 'failed' }) // not a use
    expect(await findOffer(product, 'TWICE')).not.toBeNull()
    expect((await listOwnCodes(creator))[0]!.uses).toBe(1)

    await order(creator.id, product.id, { discountCode: 'TWICE', status: 'refunded' })
    expect(await findOffer(product, 'TWICE')).toBeNull()
    expect((await listOwnCodes(creator))[0]!.uses).toBe(2)
  })

  it('refuses a discount that leaves less than €0.50 but allows 100 % off', async () => {
    const { creator, product } = await shop(1900)
    await createCode(creator, input({ code: 'ALMOST', percentOff: '98' }), stripeCalls())
    await createCode(creator, input({ code: 'FREE', percentOff: '100' }), stripeCalls())
    expect(await findOffer(product, 'ALMOST')).toBeNull() // €0.38
    expect(await findOffer(product, 'FREE')).toMatchObject({ percentOff: 100 })
  })
})

describe('sales dashboard', () => {
  /** What the dashboard must equal: sums straight over the orders table. */
  async function fromOrders(creatorId: string, since: Date | null) {
    const [row] = await db
      .select({
        sales: sql<number>`count(*)`.mapWith(Number),
        gross: sql<number>`coalesce(sum(amount_total - amount_refunded), 0)`.mapWith(Number),
        earnings: sql<number>`coalesce(sum(creator_amount - creator_amount_reversed), 0)`.mapWith(Number),
      })
      .from(orders)
      .where(
        and(
          eq(orders.creatorId, creatorId),
          inArray(orders.status, SOLD_STATUSES),
          since ? sql`${orders.paidAt} >= ${since}` : undefined,
        ),
      )
    return row!
  }

  it('totals match the orders table, with refunds, disputes and periods', async () => {
    const { creator, product } = await shop()
    const stranger = await shop()
    const now = Date.now()
    await order(creator.id, product.id)
    await order(creator.id, product.id, { paidAt: new Date(now - 3 * DAY) })
    await order(creator.id, product.id, {
      paidAt: new Date(now - 10 * DAY),
      status: 'partially_refunded',
      amountRefunded: 500,
      creatorAmountReversed: 365,
    })
    await order(creator.id, product.id, {
      paidAt: new Date(now - 40 * DAY),
      status: 'refunded',
      amountRefunded: 1900,
      creatorAmountReversed: 1387,
    })
    await order(creator.id, product.id, { status: 'dispute_lost', creatorAmountReversed: 1387 })
    await order(creator.id, product.id, { status: 'pending', paidAt: null })
    await order(creator.id, product.id, { status: 'failed', paidAt: null })
    await order(stranger.creator.id, stranger.product.id)

    const [summary] = await getSalesSummary(creator)
    expect(summary!.currency).toBe('eur')
    expect(summary!.all).toEqual(await fromOrders(creator.id, null))
    expect(summary!.all).toEqual({ sales: 5, gross: 1900 * 5 - 500 - 1900, earnings: 1387 * 5 - 365 - 1387 * 2 })
    // Days are Berlin days; these orders sit well inside or outside each period.
    expect(summary!.week.sales).toBe(3)
    expect(summary!.month.sales).toBe(4)
    expect(summary!.today.sales).toBe(2)

    const daily = await getDailyEarnings(creator, 'eur')
    expect(daily).toHaveLength(30)
    expect(daily.reduce((sum, d) => sum + d.earnings, 0)).toBe(summary!.month.earnings)

    const list = await listSales(creator, 50)
    expect(list).toHaveLength(5)
    expect(list.map((s) => s.paidAt!.getTime())).toEqual(
      [...list.map((s) => s.paidAt!.getTime())].sort((a, b) => b - a),
    )
    expect(list.find((s) => s.status === 'partially_refunded')!.earnings).toBe(1387 - 365)
    expect(Object.keys(list[0]!)).not.toContain('buyerId')

    expect(await getSalesSummary(await makeCreator())).toEqual([])
  })

  it('counts active subscribers, top recipes and the funnel for this creator only', async () => {
    const { creator, recipe, product } = await shop()
    const vault = await makeProduct(creator.id, [{ recipeId: recipe.id }], {
      type: 'subscription',
      interval: 'month',
      priceCents: 699,
    })
    const future = new Date(Date.now() + 20 * DAY)
    const active = { productId: vault.id, stripeSubscriptionId: `sub_${uid()}`, currentPeriodEnd: future }
    await db.insert(entitlements).values([
      { buyerId: await buyer(), ...active },
      { buyerId: await buyer(), ...active, status: 'past_due' },
      { buyerId: await buyer(), ...active, status: 'canceled' },
      { buyerId: await buyer(), ...active, currentPeriodEnd: new Date(Date.now() - DAY) },
      { buyerId: await buyer(), productId: product.id }, // a cookbook, not a subscription
    ])
    expect(await countActiveSubscribers(creator)).toBe(2)

    const second = await makeRecipe(creator.id)
    await db.insert(recipeOpens).values([
      { buyerId: await buyer(), recipeId: recipe.id },
      { buyerId: await buyer(), recipeId: recipe.id },
      { buyerId: await buyer(), recipeId: second.id },
    ])
    expect((await getTopRecipes(creator, 5)).map((r) => [r.id, r.buyers])).toEqual([
      [recipe.id, 2],
      [second.id, 1],
    ])

    await countProductEvent(product.id, 'views')
    await countProductEvent(product.id, 'views')
    await countProductEvent(product.id, 'checkouts')
    await db.insert(productStats).values({ productId: product.id, day: '2020-01-01', views: 99 }) // too old
    await order(creator.id, product.id)
    await order(creator.id, vault.id, { stripeCheckoutSessionId: null, stripeInvoiceId: `in_${uid()}` }) // a renewal
    const funnel = await getFunnel(creator)
    expect(funnel.find((p) => p.id === product.id)).toMatchObject({ views: 2, checkouts: 1, sales: 1 })
    expect(funnel.find((p) => p.id === vault.id)).toMatchObject({ views: 0, checkouts: 0, sales: 0 })
    expect(await getFunnel(await makeCreator())).toEqual([])
  })
})

import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { creators, orders, recipeOpens, user } from '@/db/schema'
import {
  getOrderDetail,
  getRefundableOrder,
  getRevenue,
  listCreators,
  listOrders,
  setCreatorFee,
  setCreatorStatus,
} from '@/lib/dal/admin'
import type { Viewer } from '@/lib/dal/viewer'
import { db } from '@/lib/db'
import { refundSchema, creatorFeeSchema } from '@/lib/schemas/admin'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 14)
const admin: Viewer = { id: crypto.randomUUID(), email: 'admin@test.cookdrop.app', role: 'admin' }

/** A creator with a three-recipe cookbook and one paid order for it. */
async function sale(overrides: Partial<typeof orders.$inferInsert> = {}) {
  const creator = await makeCreator()
  const recipes = [await makeRecipe(creator.id), await makeRecipe(creator.id), await makeRecipe(creator.id)]
  const product = await makeProduct(
    creator.id,
    recipes.map((r) => ({ recipeId: r.id })),
  )
  const email = `b-${uid()}@test.cookdrop.app`
  const [buyer] = await db.insert(user).values({ email }).returning({ id: user.id })
  const [order] = await db
    .insert(orders)
    .values({
      buyerId: buyer!.id,
      productId: product.id,
      creatorId: creator.id,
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
  return { creator, recipes, product, buyerId: buyer!.id, email, order: order! }
}

describe('admin DAL', () => {
  it('refuses everyone but admins', async () => {
    const creator = await makeCreator()
    for (const role of ['buyer', 'creator'] as const) {
      const viewer: Viewer = { ...admin, role }
      await expect(getRevenue(viewer)).rejects.toThrow('Admins only')
      await expect(listOrders(viewer, {})).rejects.toThrow('Admins only')
      await expect(getOrderDetail(viewer, crypto.randomUUID())).rejects.toThrow('Admins only')
      await expect(getRefundableOrder(viewer, crypto.randomUUID())).rejects.toThrow('Admins only')
      await expect(listCreators(viewer)).rejects.toThrow('Admins only')
      await expect(setCreatorStatus(viewer, creator.id, 'suspended')).rejects.toThrow('Admins only')
      await expect(setCreatorFee(viewer, creator.id, 0)).rejects.toThrow('Admins only')
    }
  })

  it('finds orders by email, handle, order id and Stripe ids', async () => {
    const { order, email, creator } = await sale()
    for (const q of [email, `@${creator.handle}`, order.id, order.stripeChargeId!, order.stripeCheckoutSessionId!]) {
      const found = await listOrders(admin, { q })
      expect(
        found.map((o) => o.id),
        q,
      ).toEqual([order.id])
    }
    expect(await listOrders(admin, { q: 'ch_nothing' })).toEqual([])
  })

  it('filters by status', async () => {
    const { order } = await sale({ status: 'disputed' })
    const found = await listOrders(admin, { status: 'disputed' })
    expect(found.map((o) => o.id)).toContain(order.id)
    expect(found.every((o) => o.status === 'disputed')).toBe(true)
  })

  it('shows the refund-policy facts: opens of this cookbook only, and the 14-day window', async () => {
    const { order, recipes, buyerId, creator } = await sale()
    const other = await makeRecipe(creator.id)
    await db.insert(recipeOpens).values([
      { buyerId, recipeId: recipes[0]!.id },
      { buyerId, recipeId: recipes[1]!.id },
      { buyerId, recipeId: other.id }, // not in this cookbook
    ])
    expect(await getOrderDetail(admin, order.id)).toMatchObject({ recipesOpened: 2, withinRefundWindow: true })

    const { order: old } = await sale({ paidAt: new Date(Date.now() - 15 * 86_400_000) })
    expect(await getOrderDetail(admin, old.id)).toMatchObject({ recipesOpened: 0, withinRefundWindow: false })
  })

  it('offers a refund only while something is left and the charge is not disputed', async () => {
    const { order } = await sale()
    expect(await getRefundableOrder(admin, order.id)).toMatchObject({ amountTotal: 1900, amountRefunded: 0 })
    const { order: partly } = await sale({ status: 'partially_refunded', amountRefunded: 500 })
    expect(await getRefundableOrder(admin, partly.id)).toMatchObject({ amountRefunded: 500 })
    for (const status of ['refunded', 'disputed', 'dispute_lost', 'pending', 'failed'] as const) {
      const { order: o } = await sale({ status })
      expect(await getRefundableOrder(admin, o.id)).toBeNull()
    }
  })

  it('totals money per currency, net of refunds and what was taken back from creators', async () => {
    const before = (await getRevenue(admin)).money.find((m) => m.currency === 'eur')
    await sale({ status: 'partially_refunded', amountRefunded: 500, creatorAmountReversed: 365 })
    const after = (await getRevenue(admin)).money.find((m) => m.currency === 'eur')!
    const delta = (key: keyof typeof after) => Number(after[key]) - Number(before?.[key] ?? 0)
    expect(delta('orders')).toBe(1)
    expect(delta('gross')).toBe(1900)
    expect(delta('refunded')).toBe(500)
    expect(delta('creatorNet')).toBe(1022)
    // 1900 − 500 − 50 − 1022
    expect(delta('kept')).toBe(328)
  })

  it('suspends and reactivates a creator, and sets their fee', async () => {
    const creator = await makeCreator()
    expect(await setCreatorStatus(admin, creator.id, 'suspended')).toBe(creator.handle)
    expect(await setCreatorFee(admin, creator.id, 1250)).toBe(true)
    const [row] = await db.select().from(creators).where(eq(creators.id, creator.id))
    expect(row).toMatchObject({ status: 'suspended', feeBps: 1250 })
    await setCreatorStatus(admin, creator.id, 'active')
    expect((await listCreators(admin)).find((c) => c.id === creator.id)).toMatchObject({ status: 'active' })
  })
})

describe('admin input', () => {
  const orderId = crypto.randomUUID()
  it.each([
    ['19', 1900],
    ['6,99', 699],
    ['0.5', 50],
  ])('refund amount %s → %i cents', (amount, cents) => {
    expect(refundSchema.parse({ orderId, amount, confirm: 'on' }).amount).toBe(cents)
  })

  it.each([['0'], ['abc'], ['-5'], ['1.234']])('rejects refund amount %s', (amount) => {
    expect(refundSchema.safeParse({ orderId, amount, confirm: 'on' }).success).toBe(false)
  })

  it('needs the confirmation box', () => {
    expect(refundSchema.safeParse({ orderId, amount: '19' }).success).toBe(false)
  })

  it.each([
    ['10', 1000],
    ['12.5', 1250],
    ['0', 0],
    ['50', 5000],
  ])('fee %s %% → %i bps', (feePercent, bps) => {
    expect(creatorFeeSchema.parse({ creatorId: orderId, feePercent }).feePercent).toBe(bps)
  })

  it.each([['51'], ['-1'], ['ten'], ['100']])('rejects fee %s', (feePercent) => {
    expect(creatorFeeSchema.safeParse({ creatorId: orderId, feePercent }).success).toBe(false)
  })
})

import { eq } from 'drizzle-orm'
import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entitlements, orders, user } from '@/db/schema'
import { hasEntitlement } from '@/lib/dal/library'
import { db } from '@/lib/db'
import type { ChargeState } from '@/lib/stripe/refunds'
import { testEnv } from '../helpers/env'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const refundsMock = vi.hoisted(() => ({
  charges: new Map<string, ChargeState>(),
  readChargeState: vi.fn(),
  settleCreatorShare: vi.fn(),
  refundCharge: vi.fn(),
}))
vi.mock('@/lib/stripe/refunds', () => refundsMock)
const subsMock = vi.hoisted(() => ({ cancelSubscription: vi.fn(), readSubscription: vi.fn(), readInvoice: vi.fn() }))
vi.mock('@/lib/stripe/subscriptions', () => subsMock)
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }))
vi.mock('@/lib/email', () => mail)
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
const { POST } = await import('@/app/api/stripe/webhook/route')

const signer = new Stripe('sk_test_unused')
const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 14)

beforeEach(() => {
  refundsMock.readChargeState.mockReset()
  refundsMock.readChargeState.mockImplementation(async (id: string) => refundsMock.charges.get(id))
  refundsMock.settleCreatorShare.mockReset()
  subsMock.cancelSubscription.mockReset()
  mail.sendEmail.mockReset()
  mail.sendEmail.mockResolvedValue(undefined)
})

/**
 * A paid €19 order (€3.03 VAT, creator share €13.87 already transferred) and the access it gave,
 * as the checkout webhook leaves them.
 */
async function paidOrder({
  subscription = false,
  transferred = true,
  accountId = `acct_${uid()}` as string | null,
} = {}) {
  const creator = await makeCreator({ stripeAccountId: accountId })
  const recipe = await makeRecipe(creator.id)
  const product = await makeProduct(
    creator.id,
    [{ recipeId: recipe.id }],
    subscription ? { type: 'subscription', interval: 'month', priceCents: 1900 } : {},
  )
  const [buyer] = await db
    .insert(user)
    .values({ email: `b-${uid()}@test.cookdrop.app` })
    .returning({ id: user.id })
  const chargeId = `ch_${uid()}`
  const subscriptionId = subscription ? `sub_${uid()}` : null
  const [order] = await db
    .insert(orders)
    .values({
      buyerId: buyer!.id,
      productId: product.id,
      creatorId: creator.id,
      stripeCheckoutSessionId: `cs_test_${uid()}`,
      stripeSubscriptionId: subscriptionId,
      stripeChargeId: chargeId,
      stripeTransferId: transferred ? `tr_${uid()}` : null,
      amountSubtotal: 1900,
      amountTax: 303,
      amountTotal: 1900,
      stripeFeeAmount: 50,
      platformFeeAmount: 160,
      creatorAmount: transferred ? 1387 : 0,
      currency: 'eur',
      status: 'paid',
      paidAt: new Date(),
    })
    .returning()
  await db.insert(entitlements).values({
    buyerId: buyer!.id,
    productId: product.id,
    sourceOrderId: order!.id,
    stripeSubscriptionId: subscriptionId,
    currentPeriodEnd: subscription ? new Date(Date.now() + 86_400_000) : null,
  })
  return { order: order!, buyerId: buyer!.id, product, chargeId, subscriptionId, accountId }
}

function eventFor(type: string, object: Record<string, unknown>) {
  return JSON.stringify({
    id: `evt_${uid()}`,
    object: 'event',
    type,
    api_version: '2026-11-18.endive',
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    data: { object },
  })
}
const refunded = (chargeId: string) => eventFor('charge.refunded', { id: chargeId, object: 'charge' })
const dispute = (type: string, chargeId: string) =>
  eventFor(type, { id: `dp_${uid()}`, object: 'dispute', charge: chargeId })

function post(body: string) {
  const signature = signer.webhooks.generateTestHeaderString({ payload: body, secret: testEnv.STRIPE_WEBHOOK_SECRET })
  return POST(
    new Request('http://localhost/api/stripe/webhook', {
      method: 'POST',
      body,
      headers: { 'stripe-signature': signature },
    }),
  )
}

/** What Stripe says about the charge when the next event is read. */
const stripeSays = (chargeId: string, state: ChargeState) => refundsMock.charges.set(chargeId, state)
const orderRow = async (id: string) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!
const lastTarget = () => refundsMock.settleCreatorShare.mock.lastCall?.[0]?.target

describe('refunds', () => {
  it('a partial refund takes back the same share from the creator and keeps access', async () => {
    const { order, chargeId, buyerId, product, accountId } = await paidOrder()
    stripeSays(chargeId, { refunded: 500, dispute: null })
    expect((await post(refunded(chargeId))).status).toBe(200)

    expect(refundsMock.settleCreatorShare).toHaveBeenCalledWith({
      orderId: order.id,
      target: 1022, // 1387 − round(1387 × 500 / 1900)
      currency: 'eur',
      destination: accountId,
      chargeId,
    })
    expect(await orderRow(order.id)).toMatchObject({
      status: 'partially_refunded',
      amountRefunded: 500,
      creatorAmountReversed: 365,
    })
    expect(await hasEntitlement(buyerId, product.id)).toBe(true)
  })

  it('a second partial refund aims at the new total, so only the difference moves', async () => {
    const { order, chargeId } = await paidOrder()
    stripeSays(chargeId, { refunded: 500, dispute: null })
    await post(refunded(chargeId))
    stripeSays(chargeId, { refunded: 950, dispute: null })
    await post(refunded(chargeId))
    expect(lastTarget()).toBe(693)
    expect((await orderRow(order.id)).creatorAmountReversed).toBe(694)
  })

  it('a full refund takes back the whole share and ends access', async () => {
    const { order, chargeId, buyerId, product } = await paidOrder()
    stripeSays(chargeId, { refunded: 1900, dispute: null })
    await post(refunded(chargeId))
    expect(lastTarget()).toBe(0)
    expect(await orderRow(order.id)).toMatchObject({ status: 'refunded', creatorAmountReversed: 1387 })
    expect(await hasEntitlement(buyerId, product.id)).toBe(false)
    expect(subsMock.cancelSubscription).not.toHaveBeenCalled()
  })

  it('a full refund of a subscription payment also cancels the subscription', async () => {
    const { chargeId, subscriptionId } = await paidOrder({ subscription: true })
    stripeSays(chargeId, { refunded: 1900, dispute: null })
    await post(refunded(chargeId))
    expect(subsMock.cancelSubscription).toHaveBeenCalledWith(subscriptionId)
  })

  it('the same event twice moves money once', async () => {
    const { chargeId } = await paidOrder()
    stripeSays(chargeId, { refunded: 500, dispute: null })
    const body = refunded(chargeId)
    await post(body)
    await post(body)
    expect(refundsMock.settleCreatorShare).toHaveBeenCalledTimes(1)
  })

  it("refunding an old order doesn't end access a newer purchase gave", async () => {
    const old = await paidOrder()
    const [newer] = await db
      .insert(orders)
      .values({
        ...old.order,
        id: undefined,
        stripeCheckoutSessionId: `cs_test_${uid()}`,
        stripeChargeId: `ch_${uid()}`,
      })
      .returning()
    await db.update(entitlements).set({ sourceOrderId: newer!.id }).where(eq(entitlements.buyerId, old.buyerId))
    stripeSays(old.chargeId, { refunded: 1900, dispute: null })
    await post(refunded(old.chargeId))
    expect((await orderRow(old.order.id)).status).toBe('refunded')
    expect(await hasEntitlement(old.buyerId, old.product.id)).toBe(true)
  })

  it('before the share went out, only the order is updated (the transfer is reduced later)', async () => {
    const { order, chargeId } = await paidOrder({ transferred: false })
    stripeSays(chargeId, { refunded: 500, dispute: null })
    await post(refunded(chargeId))
    expect(refundsMock.settleCreatorShare).not.toHaveBeenCalled()
    expect((await orderRow(order.id)).status).toBe('partially_refunded')
  })

  it("moves no money when the creator's payout account is gone", async () => {
    const { order, chargeId } = await paidOrder({ accountId: null })
    stripeSays(chargeId, { refunded: 1900, dispute: null })
    await post(refunded(chargeId))
    expect(refundsMock.settleCreatorShare).not.toHaveBeenCalled()
    expect((await orderRow(order.id)).status).toBe('refunded')
  })

  it('asks Stripe to retry when the order for a charge is not stored yet', async () => {
    expect((await post(refunded(`ch_${uid()}`))).status).toBe(500)
  })
})

describe('disputes', () => {
  it('an opened dispute takes back the share and alerts every admin', async () => {
    const { order, chargeId } = await paidOrder()
    const [admin] = await db
      .insert(user)
      .values({ email: `admin-${uid()}@test.cookdrop.app`, role: 'admin' })
      .returning({ email: user.email })
    stripeSays(chargeId, { refunded: 0, dispute: { status: 'needs_response', held: 1900 } })
    expect((await post(dispute('charge.dispute.created', chargeId))).status).toBe(200)

    expect(lastTarget()).toBe(0)
    expect((await orderRow(order.id)).status).toBe('disputed')
    expect(mail.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: admin!.email }))
    expect(mail.sendEmail.mock.lastCall?.[0].text).toContain(`/admin/orders/${order.id}`)
  })

  it('an inquiry (no money held) marks the order but takes nothing back', async () => {
    const { order, chargeId } = await paidOrder()
    stripeSays(chargeId, { refunded: 0, dispute: { status: 'warning_needs_response', held: 0 } })
    await post(dispute('charge.dispute.created', chargeId))
    expect(lastTarget()).toBe(1387)
    expect((await orderRow(order.id)).status).toBe('disputed')
  })

  it('a won dispute sends the share again and the order is paid again', async () => {
    const { order, chargeId, buyerId, product } = await paidOrder()
    stripeSays(chargeId, { refunded: 0, dispute: { status: 'needs_response', held: 1900 } })
    await post(dispute('charge.dispute.created', chargeId))
    stripeSays(chargeId, { refunded: 0, dispute: { status: 'won', held: 0 } })
    await post(dispute('charge.dispute.closed', chargeId))

    expect(lastTarget()).toBe(1387)
    expect(await orderRow(order.id)).toMatchObject({ status: 'paid', creatorAmountReversed: 0 })
    expect(await hasEntitlement(buyerId, product.id)).toBe(true)
  })

  it('a lost dispute ends access', async () => {
    const { order, chargeId, buyerId, product } = await paidOrder()
    stripeSays(chargeId, { refunded: 0, dispute: { status: 'lost', held: 1900 } })
    await post(dispute('charge.dispute.closed', chargeId))
    expect(lastTarget()).toBe(0)
    expect((await orderRow(order.id)).status).toBe('dispute_lost')
    expect(await hasEntitlement(buyerId, product.id)).toBe(false)
  })
})

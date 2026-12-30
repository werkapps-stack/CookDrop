import { eq } from 'drizzle-orm'
import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entitlements, orders, stripeEvents, user } from '@/db/schema'
import { claimCheckoutSignIn, getCheckoutResult } from '@/lib/dal/orders'
import { db } from '@/lib/db'
import type { CheckoutFacts } from '@/lib/stripe/checkout'
import { testEnv } from '../helpers/env'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const stripeMock = vi.hoisted(() => ({
  facts: new Map<string, CheckoutFacts>(),
  readCheckout: vi.fn(),
  transferToCreator: vi.fn(),
  createCheckoutSession: vi.fn(),
}))
vi.mock('@/lib/stripe/checkout', () => stripeMock)
const { POST } = await import('@/app/api/stripe/webhook/route')

const signer = new Stripe('sk_test_unused')
const uid = () => crypto.randomUUID().replaceAll('-', '')

beforeEach(() => {
  stripeMock.readCheckout.mockReset()
  stripeMock.readCheckout.mockImplementation(async (id: string) => stripeMock.facts.get(id))
  stripeMock.transferToCreator.mockReset()
  stripeMock.transferToCreator.mockImplementation(async () => `tr_${uid().slice(0, 12)}`)
})

/** A cookbook on sale by a creator whose payouts are ready, and a Checkout Session for it. */
async function sale(overrides: Partial<CheckoutFacts> = {}) {
  const creator = await makeCreator({ stripeAccountId: `acct_${uid().slice(0, 16)}` })
  const recipe = await makeRecipe(creator.id)
  const product = await makeProduct(creator.id, [{ recipeId: recipe.id }])
  const facts: CheckoutFacts = {
    sessionId: `cs_test_${uid()}`,
    state: 'paid',
    productId: product.id,
    waiverAt: new Date(),
    buyerId: null,
    email: `b-${uid().slice(0, 10)}@test.cookdrop.app`,
    country: 'DE',
    customerId: `cus_${uid().slice(0, 14)}`,
    currency: 'eur',
    amountSubtotal: 1900,
    amountDiscount: 0,
    amountTax: 303,
    amountTotal: 1900,
    paymentIntentId: `pi_${uid().slice(0, 14)}`,
    chargeId: `ch_${uid().slice(0, 14)}`,
    stripeFee: 50,
    invoiceId: `in_${uid().slice(0, 14)}`,
    ...overrides,
  }
  stripeMock.facts.set(facts.sessionId, facts)
  return { creator, recipe, product, facts }
}

function event(type: string, sessionId: string, { id = `evt_${uid()}`, mode = 'payment' } = {}) {
  return JSON.stringify({
    id,
    object: 'event',
    type,
    api_version: '2026-11-18.endive',
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    data: { object: { id: sessionId, object: 'checkout.session', mode } },
  })
}

function post(
  body: string,
  signature = signer.webhooks.generateTestHeaderString({ payload: body, secret: testEnv.STRIPE_WEBHOOK_SECRET }),
) {
  return POST(
    new Request('http://localhost/api/stripe/webhook', {
      method: 'POST',
      body,
      headers: { 'stripe-signature': signature },
    }),
  )
}

const orderFor = async (sessionId: string) =>
  (await db.select().from(orders).where(eq(orders.stripeCheckoutSessionId, sessionId)))[0]
const accessFor = (buyerId: string) => db.select().from(entitlements).where(eq(entitlements.buyerId, buyerId))

describe('checkout webhook', () => {
  it('rejects a bad signature without reading anything', async () => {
    const res = await post(event('checkout.session.completed', 'cs_test_x'), 't=1,v1=bad')
    expect(res.status).toBe(400)
    expect(stripeMock.readCheckout).not.toHaveBeenCalled()
  })

  it('turns a paid session into one order, one access and one transfer of the creator amount', async () => {
    const { facts, product, creator } = await sale()
    const body = event('checkout.session.completed', facts.sessionId)
    expect((await post(body)).status).toBe(200)

    const order = await orderFor(facts.sessionId)
    expect(order).toMatchObject({
      status: 'paid',
      productId: product.id,
      creatorId: creator.id,
      amountTotal: 1900,
      amountTax: 303,
      stripeFeeAmount: 50,
      platformFeeAmount: 160,
      creatorAmount: 1387,
      buyerCountry: 'DE',
    })
    expect(order!.withdrawalWaiverAt).toBeInstanceOf(Date)
    expect(order!.stripeTransferId).toMatch(/^tr_/)
    expect(stripeMock.transferToCreator).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ orderId: order!.id, amount: 1387, currency: 'eur', chargeId: facts.chargeId }),
    )
    expect(await accessFor(order!.buyerId!)).toHaveLength(1)
  })

  it('creates nothing twice when Stripe repeats the event, sends another one, or both race', async () => {
    const { facts } = await sale()
    const body = event('checkout.session.completed', facts.sessionId)
    await Promise.all([post(body), post(body)])
    await post(body)
    await post(event('checkout.session.async_payment_succeeded', facts.sessionId))

    const rows = await db.select().from(orders).where(eq(orders.stripeCheckoutSessionId, facts.sessionId))
    expect(rows).toHaveLength(1)
    expect(await accessFor(rows[0]!.buyerId!)).toHaveLength(1)
    // A race may call Stripe twice, but always for the same order: the idempotency key
    // (transfer_<order id>) makes Stripe return the same transfer.
    expect(new Set(stripeMock.transferToCreator.mock.calls.map(([t]) => t.orderId))).toEqual(new Set([rows[0]!.id]))
    expect(rows[0]!.stripeTransferId).toMatch(/^tr_/)
  })

  it('creates the buyer unverified, or uses the account that already has the email', async () => {
    const { facts } = await sale()
    await post(event('checkout.session.completed', facts.sessionId))
    const [created] = await db.select().from(user).where(eq(user.email, facts.email!))
    expect(created).toMatchObject({ emailVerified: false, role: 'buyer', stripeCustomerId: facts.customerId })
    expect((await orderFor(facts.sessionId))!.signinUsedAt).toBeNull()

    const again = await sale({ email: facts.email!.toUpperCase() })
    await post(event('checkout.session.completed', again.facts.sessionId))
    const second = await orderFor(again.facts.sessionId)
    expect(second!.buyerId).toBe(created!.id)
    expect(second!.signinUsedAt).not.toBeNull() // the account existed: no success-page sign-in
  })

  it('uses the signed-in buyer who started Checkout', async () => {
    const buyer = await makeCreator()
    const { facts } = await sale({ buyerId: buyer.viewer.id, email: 'typed-elsewhere@test.cookdrop.app' })
    await post(event('checkout.session.completed', facts.sessionId))
    expect((await orderFor(facts.sessionId))!.buyerId).toBe(buyer.viewer.id)
  })

  it('gives no access while a bank payment clears, then unlocks when it succeeds', async () => {
    const { facts } = await sale({ state: 'pending', chargeId: null, stripeFee: null })
    await post(event('checkout.session.completed', facts.sessionId))
    const pending = await orderFor(facts.sessionId)
    expect(pending!.status).toBe('pending')
    expect(await accessFor(pending!.buyerId!)).toHaveLength(0)
    expect(stripeMock.transferToCreator).not.toHaveBeenCalled()

    stripeMock.facts.set(facts.sessionId, { ...facts, state: 'paid', chargeId: 'ch_sepa', stripeFee: 35 })
    expect((await post(event('checkout.session.async_payment_succeeded', facts.sessionId))).status).toBe(200)
    expect((await orderFor(facts.sessionId))!.status).toBe('paid')
    expect(await accessFor(pending!.buyerId!)).toHaveLength(1)
    expect(stripeMock.transferToCreator).toHaveBeenCalledOnce()
  })

  it('marks a bounced bank payment failed, without access', async () => {
    const { facts } = await sale({ state: 'pending', chargeId: null, stripeFee: null })
    await post(event('checkout.session.completed', facts.sessionId))
    expect((await post(event('checkout.session.async_payment_failed', facts.sessionId))).status).toBe(200)
    const order = await orderFor(facts.sessionId)
    expect(order!.status).toBe('failed')
    expect(await accessFor(order!.buyerId!)).toHaveLength(0)
  })

  it('keeps access when the transfer fails, logs the error and lets Stripe retry', async () => {
    const { facts } = await sale()
    const body = event('checkout.session.completed', facts.sessionId)
    stripeMock.transferToCreator.mockRejectedValueOnce(new Error('Stripe is down'))

    expect((await post(body)).status).toBe(500)
    const order = await orderFor(facts.sessionId)
    expect(order!.stripeTransferId).toBeNull()
    expect(await accessFor(order!.buyerId!)).toHaveLength(1)
    const eventId = JSON.parse(body).id as string
    expect((await db.select().from(stripeEvents).where(eq(stripeEvents.id, eventId)))[0]).toMatchObject({
      processedAt: null,
      error: 'Stripe is down',
    })

    expect((await post(body)).status).toBe(200)
    expect((await orderFor(facts.sessionId))!.stripeTransferId).toMatch(/^tr_/)
    expect((await db.select().from(stripeEvents).where(eq(stripeEvents.id, eventId)))[0]!.processedAt).not.toBeNull()
  })

  it('retries while Stripe has no fee for the charge yet', async () => {
    const { facts } = await sale({ stripeFee: null })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(500)
    expect(stripeMock.transferToCreator).not.toHaveBeenCalled()
  })

  it('leaves subscription sessions alone until M4 part 2', async () => {
    const { facts } = await sale()
    expect((await post(event('checkout.session.completed', facts.sessionId, { mode: 'subscription' }))).status).toBe(
      200,
    )
    expect(stripeMock.readCheckout).not.toHaveBeenCalled()
    expect(await orderFor(facts.sessionId)).toBeUndefined()
  })
})

describe('success page sign-in', () => {
  async function paid() {
    const { facts } = await sale()
    await post(event('checkout.session.completed', facts.sessionId))
    return facts.sessionId
  }

  it('works once, for the buyer this purchase created', async () => {
    const sessionId = await paid()
    expect((await getCheckoutResult(sessionId))?.canSignIn).toBe(true)
    const claim = await claimCheckoutSignIn(sessionId)
    expect(claim?.buyerId).toBe((await orderFor(sessionId))!.buyerId)
    expect(await claimCheckoutSignIn(sessionId)).toBeNull()
    expect((await getCheckoutResult(sessionId))?.canSignIn).toBe(false)
  })

  it('is refused after 60 minutes', async () => {
    const sessionId = await paid()
    await db
      .update(orders)
      .set({ createdAt: new Date(Date.now() - 61 * 60 * 1000) })
      .where(eq(orders.stripeCheckoutSessionId, sessionId))
    expect(await claimCheckoutSignIn(sessionId)).toBeNull()
  })

  it('is refused once the email owner has logged in (account verified)', async () => {
    const sessionId = await paid()
    await db
      .update(user)
      .set({ emailVerified: true })
      .where(eq(user.id, (await orderFor(sessionId))!.buyerId!))
    expect(await claimCheckoutSignIn(sessionId)).toBeNull()
  })

  it('is refused while the payment is pending, and for unknown sessions', async () => {
    const { facts } = await sale({ state: 'pending', chargeId: null, stripeFee: null })
    await post(event('checkout.session.completed', facts.sessionId))
    expect(await claimCheckoutSignIn(facts.sessionId)).toBeNull()
    expect(await claimCheckoutSignIn('cs_test_doesnotexist123')).toBeNull()
  })
})

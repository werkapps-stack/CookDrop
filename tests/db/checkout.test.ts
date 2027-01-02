import { eq } from 'drizzle-orm'
import Stripe from 'stripe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { creators, entitlements, orders, stripeEvents, user } from '@/db/schema'
import { hasEntitlement } from '@/lib/dal/library'
import { claimCheckoutSignIn, getCheckoutResult } from '@/lib/dal/orders'
import { db } from '@/lib/db'
import type { CheckoutFacts } from '@/lib/stripe/checkout'
import type { SubscriptionFacts } from '@/lib/stripe/subscriptions'
import { testEnv } from '../helpers/env'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const stripeMock = vi.hoisted(() => ({
  facts: new Map<string, CheckoutFacts>(),
  readCheckout: vi.fn(),
  transferToCreator: vi.fn(),
  createCheckoutSession: vi.fn(),
  idOf: (value: string | { id: string } | null | undefined) =>
    typeof value === 'string' ? value : (value?.id ?? null),
}))
vi.mock('@/lib/stripe/checkout', () => stripeMock)
const subsMock = vi.hoisted(() => ({
  invoices: new Map<string, CheckoutFacts>(),
  subscriptions: new Map<string, SubscriptionFacts>(),
  readInvoice: vi.fn(),
  readSubscription: vi.fn(),
}))
vi.mock('@/lib/stripe/subscriptions', () => subsMock)
const refundsMock = vi.hoisted(() => ({
  readChargeState: vi.fn(),
  settleCreatorShare: vi.fn(),
  refundCharge: vi.fn(),
}))
vi.mock('@/lib/stripe/refunds', () => refundsMock)
const mail = vi.hoisted(() => ({ sendEmail: vi.fn() }))
vi.mock('@/lib/email', () => mail)
// Keys and values instead of the English text: enough to see what went into each email.
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    [key, ...Object.values(values ?? {})].join(' '),
}))
const { POST } = await import('@/app/api/stripe/webhook/route')

const signer = new Stripe('sk_test_unused')
const uid = () => crypto.randomUUID().replaceAll('-', '')

beforeEach(() => {
  mail.sendEmail.mockReset()
  mail.sendEmail.mockResolvedValue(undefined)
  stripeMock.readCheckout.mockReset()
  stripeMock.readCheckout.mockImplementation(async (id: string) => stripeMock.facts.get(id))
  stripeMock.transferToCreator.mockReset()
  stripeMock.transferToCreator.mockImplementation(async () => `tr_${uid().slice(0, 12)}`)
  subsMock.readInvoice.mockReset()
  subsMock.readInvoice.mockImplementation(async (id: string, sessionId: string | null) => {
    const facts = subsMock.invoices.get(id)
    return facts ? { ...facts, sessionId } : null
  })
  refundsMock.readChargeState.mockReset()
  refundsMock.settleCreatorShare.mockReset()
  subsMock.readSubscription.mockReset()
  subsMock.readSubscription.mockImplementation(async (id: string) => subsMock.subscriptions.get(id))
})

type SessionFacts = CheckoutFacts & { sessionId: string }

/** A cookbook on sale by a creator whose payouts are ready, and a Checkout Session for it. */
async function sale(
  overrides: Partial<Omit<CheckoutFacts, 'sessionId'>> = {},
  type: 'cookbook' | 'subscription' = 'cookbook',
) {
  const creator = await makeCreator({ stripeAccountId: `acct_${uid().slice(0, 16)}` })
  const recipe = await makeRecipe(creator.id)
  const product = await makeProduct(
    creator.id,
    [{ recipeId: recipe.id }],
    type === 'subscription' ? { type, interval: 'month', priceCents: 500 } : {},
  )
  const facts: SessionFacts = {
    state: 'paid',
    productId: product.id,
    waiverAt: new Date(),
    buyerId: null,
    email: `b-${uid().slice(0, 10)}@test.cookdrop.app`,
    country: 'DE',
    locale: 'en',
    customerId: `cus_${uid().slice(0, 14)}`,
    currency: 'eur',
    amountSubtotal: 1900,
    amountDiscount: 0,
    amountTax: 303,
    amountTotal: 1900,
    discountCode: null,
    paymentIntentId: `pi_${uid().slice(0, 14)}`,
    chargeId: `ch_${uid().slice(0, 14)}`,
    stripeFee: 50,
    invoiceId: `in_${uid().slice(0, 14)}`,
    subscriptionId: null,
    periodEnd: null,
    isRenewal: false,
    ...overrides,
    sessionId: `cs_test_${uid()}`,
  }
  stripeMock.facts.set(facts.sessionId, facts)
  return { creator, recipe, product, facts }
}

/** A signed-payload body for one event; `object` is the snapshot Stripe would send. */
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

const event = (type: string, sessionId: string) =>
  eventFor(type, { id: sessionId, object: 'checkout.session', mode: 'payment' })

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

  it('stores the discount code and splits the discounted total (D28)', async () => {
    // 20 % off €19: €15.20 with €2.43 VAT (19 % included).
    const { facts } = await sale({ amountDiscount: 380, amountTotal: 1520, amountTax: 243, discountCode: 'MARIE20' })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(200)
    const order = await orderFor(facts.sessionId)
    // net 1277, fee 128, Stripe 50 → creator 1099
    expect(order).toMatchObject({
      discountCode: 'MARIE20',
      amountDiscount: 380,
      amountTotal: 1520,
      creatorAmount: 1099,
    })
    expect(stripeMock.transferToCreator).toHaveBeenCalledWith(expect.objectContaining({ amount: 1099 }))
  })

  it('completes a 100 % off order without a transfer', async () => {
    const { facts } = await sale({
      amountDiscount: 1900,
      amountTotal: 0,
      amountTax: 0,
      stripeFee: 0,
      chargeId: null,
      paymentIntentId: null,
      discountCode: 'FREE',
    })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(200)
    const order = await orderFor(facts.sessionId)
    expect(order).toMatchObject({ status: 'paid', amountTotal: 0, creatorAmount: 0, stripeTransferId: null })
    expect(stripeMock.transferToCreator).not.toHaveBeenCalled()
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

  it('reopens access when someone buys again after it was taken away', async () => {
    const { facts, product } = await sale()
    await post(event('checkout.session.completed', facts.sessionId))
    const buyerId = (await orderFor(facts.sessionId))!.buyerId!
    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, buyerId))
    // A late repeat of the old purchase doesn't reopen it…
    await post(event('checkout.session.async_payment_succeeded', facts.sessionId))
    expect(await hasEntitlement(buyerId, product.id)).toBe(false)

    // …a new payment does.
    const again: SessionFacts = {
      ...facts,
      sessionId: `cs_test_${uid()}`,
      invoiceId: `in_${uid().slice(0, 14)}`,
      paymentIntentId: `pi_${uid().slice(0, 14)}`,
      chargeId: `ch_${uid().slice(0, 14)}`,
    }
    stripeMock.facts.set(again.sessionId, again)
    await post(event('checkout.session.completed', again.sessionId))
    expect(await hasEntitlement(buyerId, product.id)).toBe(true)
  })

  it('a refund that lands before the share went out: the share is sent, then reduced', async () => {
    const { facts } = await sale({ stripeFee: null })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(500)
    refundsMock.readChargeState.mockResolvedValue({ refunded: 500, dispute: null })
    const refund = eventFor('charge.refunded', { id: facts.chargeId, object: 'charge' })
    expect((await post(refund)).status).toBe(200)
    expect(refundsMock.settleCreatorShare).not.toHaveBeenCalled()

    stripeMock.facts.set(facts.sessionId, { ...facts, stripeFee: 50 })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(200)
    expect(stripeMock.transferToCreator).toHaveBeenCalledWith(expect.objectContaining({ amount: 1387 }))
    expect(refundsMock.settleCreatorShare).toHaveBeenCalledWith(expect.objectContaining({ target: 1022 }))
    expect(await orderFor(facts.sessionId)).toMatchObject({ status: 'partially_refunded', creatorAmountReversed: 365 })
  })

  it('sends the welcome and "New sale" once, even when the transfer has to be retried (D29)', async () => {
    const { facts, creator } = await sale({ stripeFee: null })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(500)
    stripeMock.facts.set(facts.sessionId, { ...facts, stripeFee: 50 })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(200)
    expect(mail.sendEmail.mock.calls.map(([m]) => m.to).sort()).toEqual([creator.viewer.email, facts.email].sort())
    const notice = mail.sendEmail.mock.calls.find(([m]) => m.to === creator.viewer.email)![0]
    expect(notice.subject).toContain('€19')
    expect(notice.text).toContain('/studio/sales')
  })

  it('emails the buyer in the language they paid in, and the creator in theirs (D33)', async () => {
    const mailTo = (email: string | null) => mail.sendEmail.mock.calls.findLast(([m]) => m.to === email)![0]

    // Creator on "Automatic", last seen in English; the buyer paid on the German site.
    const first = await sale({ locale: 'de' })
    await db.update(user).set({ locale: null, seenLocale: 'en' }).where(eq(user.id, first.creator.viewer.id))
    expect((await post(event('checkout.session.completed', first.facts.sessionId))).status).toBe(200)
    expect(mailTo(first.facts.email).html).toContain('<html lang="de">')
    expect(mailTo(first.creator.viewer.email).html).toContain('<html lang="en">')
    const [buyer] = await db
      .select({ seenLocale: user.seenLocale })
      .from(user)
      .where(eq(user.email, first.facts.email!))
    expect(buyer?.seenLocale).toBe('de')

    // A language the creator picked wins over the one last seen.
    const second = await sale({ locale: 'en' })
    await db.update(user).set({ locale: 'de', seenLocale: 'en' }).where(eq(user.id, second.creator.viewer.id))
    expect((await post(event('checkout.session.completed', second.facts.sessionId))).status).toBe(200)
    expect(mailTo(second.facts.email).html).toContain('<html lang="en">')
    expect(mailTo(second.creator.viewer.email).html).toContain('<html lang="de">')
  })

  it('sends no "New sale" when the creator turned it off', async () => {
    const { facts, creator } = await sale()
    await db.update(creators).set({ notifyOnSale: false }).where(eq(creators.id, creator.id))
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(200)
    expect(mail.sendEmail.mock.calls.map(([m]) => m.to)).toEqual([facts.email])
  })

  it('retries while Stripe has no fee for the charge yet', async () => {
    const { facts } = await sale({ stripeFee: null })
    expect((await post(event('checkout.session.completed', facts.sessionId))).status).toBe(500)
    expect(stripeMock.transferToCreator).not.toHaveBeenCalled()
  })
})

describe('subscriptions', () => {
  const DAY = 24 * 60 * 60 * 1000

  /** A vault subscription: its Checkout Session and first invoice (paid unless overridden). */
  async function subscribe(overrides: Partial<Omit<CheckoutFacts, 'sessionId'>> = {}) {
    const subscriptionId = `sub_${uid().slice(0, 14)}`
    const s = await sale(
      {
        amountSubtotal: 500,
        amountTax: 80,
        amountTotal: 500,
        stripeFee: 33,
        subscriptionId,
        periodEnd: new Date(Date.now() + 30 * DAY),
        ...overrides,
      },
      'subscription',
    )
    const invoiceId = s.facts.invoiceId!
    subsMock.invoices.set(invoiceId, s.facts)
    subsMock.subscriptions.set(subscriptionId, { id: subscriptionId, status: 'active', periodEnd: s.facts.periodEnd })
    return { ...s, subscriptionId, invoiceId }
  }

  const sessionDone = (sessionId: string, invoiceId: string) =>
    eventFor('checkout.session.completed', {
      id: sessionId,
      object: 'checkout.session',
      mode: 'subscription',
      invoice: invoiceId,
    })
  const invoiceEvent = (
    type: 'invoice.paid' | 'invoice.payment_failed',
    invoiceId: string,
    subscriptionId: string,
    { billing_reason = 'subscription_create', attempt_count = 1 } = {},
  ) =>
    eventFor(type, {
      id: invoiceId,
      object: 'invoice',
      billing_reason,
      attempt_count,
      parent: { type: 'subscription_details', subscription_details: { subscription: subscriptionId, metadata: {} } },
    })
  const subEvent = (type: string, subscriptionId: string) =>
    eventFor(type, { id: subscriptionId, object: 'subscription' })

  const ordersOf = (subscriptionId: string) =>
    db.select().from(orders).where(eq(orders.stripeSubscriptionId, subscriptionId)).orderBy(orders.createdAt)
  const accessOf = async (subscriptionId: string) =>
    (await db.select().from(entitlements).where(eq(entitlements.stripeSubscriptionId, subscriptionId)))[0]

  it('turns the first invoice into one order, one transfer and access until the period ends', async () => {
    const { facts, subscriptionId, invoiceId, product } = await subscribe()
    expect((await post(sessionDone(facts.sessionId, invoiceId))).status).toBe(200)
    expect((await post(invoiceEvent('invoice.paid', invoiceId, subscriptionId))).status).toBe(200)

    const rows = await ordersOf(subscriptionId)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      status: 'paid',
      stripeInvoiceId: invoiceId,
      stripeCheckoutSessionId: facts.sessionId,
      productId: product.id,
      creatorAmount: 500 - 80 - 42 - 33, // net 420, 10 % fee 42, Stripe fee 33
    })
    expect(stripeMock.transferToCreator).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ orderId: rows[0]!.id, amount: 345 }),
    )
    const access = await accessOf(subscriptionId)
    expect(access).toMatchObject({ status: 'active', productId: product.id, currentPeriodEnd: facts.periodEnd })
    expect(await hasEntitlement(access!.buyerId, product.id)).toBe(true)
    // The success page finds it by its session, and the new buyer may sign in once.
    expect(await getCheckoutResult(facts.sessionId)).toMatchObject({ status: 'paid', canSignIn: true })
  })

  it('links the session when invoice.paid arrived first', async () => {
    const { facts, subscriptionId, invoiceId } = await subscribe()
    await post(invoiceEvent('invoice.paid', invoiceId, subscriptionId))
    expect((await ordersOf(subscriptionId))[0]!.stripeCheckoutSessionId).toBeNull()

    await post(sessionDone(facts.sessionId, invoiceId))
    const rows = await ordersOf(subscriptionId)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.stripeCheckoutSessionId).toBe(facts.sessionId)
    expect(stripeMock.transferToCreator).toHaveBeenCalledOnce()
  })

  it('makes each renewal its own order and transfer, for the same buyer, and extends access', async () => {
    const { facts, subscriptionId, invoiceId } = await subscribe()
    await post(sessionDone(facts.sessionId, invoiceId))
    const [first] = await ordersOf(subscriptionId)

    const renewal: CheckoutFacts = {
      ...facts,
      sessionId: null,
      invoiceId: `in_${uid().slice(0, 14)}`,
      // The card holder changed their email in the portal: still the same buyer.
      email: `changed-${uid().slice(0, 8)}@test.cookdrop.app`,
      chargeId: `ch_${uid().slice(0, 14)}`,
      periodEnd: new Date(Date.now() + 60 * DAY),
      isRenewal: true,
    }
    subsMock.invoices.set(renewal.invoiceId!, renewal)
    const body = invoiceEvent('invoice.paid', renewal.invoiceId!, subscriptionId, {
      billing_reason: 'subscription_cycle',
    })
    await post(body)
    await post(body)

    const rows = await ordersOf(subscriptionId)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({ buyerId: first!.buyerId, status: 'paid', stripeCheckoutSessionId: null })
    expect(rows[1]!.signinUsedAt).not.toBeNull()
    expect(stripeMock.transferToCreator).toHaveBeenCalledTimes(2)
    expect(stripeMock.transferToCreator).toHaveBeenLastCalledWith(
      expect.objectContaining({ orderId: rows[1]!.id, chargeId: renewal.chargeId }),
    )
    expect((await accessOf(subscriptionId))!.currentPeriodEnd).toEqual(renewal.periodEnd)
    expect(await db.select().from(user).where(eq(user.email, renewal.email!))).toHaveLength(0)
  })

  it('keeps access while a renewal is retried, and ends it when Stripe cancels', async () => {
    const { facts, subscriptionId, invoiceId, product } = await subscribe()
    await post(sessionDone(facts.sessionId, invoiceId))
    const buyerId = (await accessOf(subscriptionId))!.buyerId

    subsMock.subscriptions.set(subscriptionId, { id: subscriptionId, status: 'past_due', periodEnd: facts.periodEnd })
    const failed = invoiceEvent('invoice.payment_failed', `in_${uid().slice(0, 14)}`, subscriptionId, {
      billing_reason: 'subscription_cycle',
    })
    expect((await post(failed)).status).toBe(200)
    expect((await accessOf(subscriptionId))!.status).toBe('past_due')
    expect(await hasEntitlement(buyerId, product.id)).toBe(true)

    subsMock.subscriptions.set(subscriptionId, { id: subscriptionId, status: 'canceled', periodEnd: facts.periodEnd })
    expect((await post(subEvent('customer.subscription.deleted', subscriptionId))).status).toBe(200)
    expect((await accessOf(subscriptionId))!.status).toBe('canceled')
    expect(await hasEntitlement(buyerId, product.id)).toBe(false)
  })

  it('canceling in the Customer Portal keeps access until the paid period ends', async () => {
    const { facts, subscriptionId, invoiceId, product } = await subscribe()
    await post(sessionDone(facts.sessionId, invoiceId))
    const buyerId = (await accessOf(subscriptionId))!.buyerId
    // Portal cancel = cancel at period end: Stripe keeps the subscription active until then.
    subsMock.subscriptions.set(subscriptionId, { id: subscriptionId, status: 'active', periodEnd: facts.periodEnd })
    expect((await post(subEvent('customer.subscription.updated', subscriptionId))).status).toBe(200)
    expect(await accessOf(subscriptionId)).toMatchObject({ status: 'active', currentPeriodEnd: facts.periodEnd })
    expect(await hasEntitlement(buyerId, product.id)).toBe(true)
  })

  it('ends access when the paid period is over, even before Stripe says so', async () => {
    const { facts, subscriptionId, invoiceId, product } = await subscribe()
    await post(sessionDone(facts.sessionId, invoiceId))
    const access = await accessOf(subscriptionId)
    await db
      .update(entitlements)
      .set({ currentPeriodEnd: new Date(Date.now() - 1000) })
      .where(eq(entitlements.id, access!.id))
    expect(await hasEntitlement(access!.buyerId, product.id)).toBe(false)
  })

  it('never reopens revoked access on a status sync', async () => {
    const { facts, subscriptionId, invoiceId } = await subscribe()
    await post(sessionDone(facts.sessionId, invoiceId))
    await db
      .update(entitlements)
      .set({ status: 'revoked' })
      .where(eq(entitlements.stripeSubscriptionId, subscriptionId))
    await post(subEvent('customer.subscription.updated', subscriptionId))
    expect((await accessOf(subscriptionId))!.status).toBe('revoked')
  })

  it('waits for a first bank payment, and marks it failed if it bounces', async () => {
    const { facts, subscriptionId, invoiceId } = await subscribe({ state: 'pending', chargeId: null, stripeFee: null })
    await post(sessionDone(facts.sessionId, invoiceId))
    expect((await ordersOf(subscriptionId))[0]!.status).toBe('pending')
    expect(await accessOf(subscriptionId)).toBeUndefined()

    expect((await post(invoiceEvent('invoice.payment_failed', invoiceId, subscriptionId))).status).toBe(200)
    expect((await ordersOf(subscriptionId))[0]!.status).toBe('failed')
    expect(await accessOf(subscriptionId)).toBeUndefined()
  })

  it('ignores invoices of one-off purchases', async () => {
    const body = eventFor('invoice.paid', { id: 'in_oneoff', object: 'invoice', parent: null })
    expect((await post(body)).status).toBe(200)
    expect(subsMock.readInvoice).not.toHaveBeenCalled()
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

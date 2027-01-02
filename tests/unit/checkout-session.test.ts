import { beforeEach, describe, expect, it, vi } from 'vitest'

const create = vi.hoisted(() => vi.fn(async () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' })))
vi.mock('@/lib/stripe/client', () => ({ stripe: () => ({ checkout: { sessions: { create } } }) }))
const { createCheckoutSession } = await import('@/lib/stripe/checkout')

const product = {
  id: 'p1',
  creatorId: 'c1',
  title: 'Winter Pot',
  slug: 'winter-pot',
  priceCents: 1900,
  currency: 'eur',
  interval: null,
}
const input = { product, handle: 'marie', buyer: null, waiverAt: new Date(), discount: null, locale: 'de' as const }

beforeEach(() => create.mockClear())

describe('createCheckoutSession', () => {
  // Stripe refuses a transfer that sets `transfer_group` when its source charge already has one,
  // which stopped every creator transfer on cookdrop.app (found 2027-01-02).
  it('leaves the charge without a transfer group, so the creator transfer can set order_<id>', async () => {
    await createCheckoutSession(input)
    const params = (create.mock.calls[0] as unknown as [Record<string, Record<string, unknown>>])[0]
    expect(params.mode).toBe('payment')
    expect(params.payment_intent_data).toEqual({ metadata: { product_id: 'p1', creator_id: 'c1' } })
    expect(JSON.stringify(params)).not.toContain('transfer_group')
  })

  it("opens Checkout in the buyer's language and keeps it for the webhook's emails (D33)", async () => {
    await createCheckoutSession(input)
    const params = (create.mock.calls[0] as unknown as [{ locale: string; metadata: Record<string, string> }])[0]
    expect(params.locale).toBe('de')
    expect(params.metadata.locale).toBe('de')
  })

  it('does the same for subscriptions', async () => {
    await createCheckoutSession({ ...input, product: { ...product, interval: 'month' } })
    expect(JSON.stringify(create.mock.calls[0])).not.toContain('transfer_group')
  })
})

import type Stripe from 'stripe'
import { describe, expect, it } from 'vitest'
import { payoutStatus } from '@/lib/stripe/payout-status'

type Due = 'currently_due' | 'eventually_due' | 'past_due'

/** Minimal Accounts v2 object with the fields payoutStatus reads. */
function account(transfers: string | null, entries: { from: 'user' | 'stripe'; due: Due }[] = []) {
  return {
    configuration: transfers
      ? { recipient: { applied: true, capabilities: { stripe_balance: { stripe_transfers: { status: transfers } } } } }
      : null,
    requirements: {
      entries: entries.map((e) => ({ awaiting_action_from: e.from, minimum_deadline: { status: e.due } })),
    },
  } as unknown as Stripe.V2.Core.Account // test fixture: only the fields read matter
}

describe('payoutStatus', () => {
  it('is ready when transfers are active, even with later requirements', () => {
    expect(payoutStatus(account('active'))).toBe('ready')
    expect(payoutStatus(account('active', [{ from: 'user', due: 'eventually_due' }]))).toBe('ready')
  })

  it('needs the creator when they have something due now or overdue', () => {
    expect(payoutStatus(account('pending', [{ from: 'user', due: 'currently_due' }]))).toBe('action_required')
    expect(payoutStatus(account('restricted', [{ from: 'user', due: 'past_due' }]))).toBe('action_required')
  })

  it('a freshly created account with nothing collected needs the creator', () => {
    expect(payoutStatus(account(null, [{ from: 'user', due: 'currently_due' }]))).toBe('action_required')
  })

  it('waits for Stripe when only Stripe has work to do', () => {
    expect(payoutStatus(account('pending', [{ from: 'stripe', due: 'currently_due' }]))).toBe('in_review')
    expect(payoutStatus(account('pending'))).toBe('in_review')
  })

  it("doesn't nag about requirements that are only eventually due", () => {
    expect(payoutStatus(account('pending', [{ from: 'user', due: 'eventually_due' }]))).toBe('in_review')
  })

  it('is rejected when Stripe rejects or cannot support the account', () => {
    expect(payoutStatus(account('rejected'))).toBe('rejected')
    expect(payoutStatus(account('unsupported', [{ from: 'user', due: 'currently_due' }]))).toBe('rejected')
  })
})

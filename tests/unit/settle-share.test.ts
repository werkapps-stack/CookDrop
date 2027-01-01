import { beforeEach, describe, expect, it, vi } from 'vitest'

type FakeTransfer = { id: string; amount: number; amount_reversed: number }

/** A fake Stripe account: transfers for one order, reversals and new transfers recorded. */
const fake = vi.hoisted(() => ({
  transfers: [] as FakeTransfer[],
  created: [] as { params: Record<string, unknown>; key: string }[],
  reversals: [] as { id: string; amount: number; key: string }[],
}))
vi.mock('@/lib/stripe/client', () => ({
  stripe: () => ({
    transfers: {
      list: () => ({ autoPagingToArray: async () => fake.transfers }),
      create: async (params: Record<string, unknown>, opts: { idempotencyKey: string }) => {
        fake.created.push({ params, key: opts.idempotencyKey })
      },
      createReversal: async (id: string, params: { amount: number }, opts: { idempotencyKey: string }) => {
        fake.reversals.push({ id, amount: params.amount, key: opts.idempotencyKey })
        const t = fake.transfers.find((x) => x.id === id)!
        t.amount_reversed += params.amount
      },
    },
  }),
}))
const { settleCreatorShare } = await import('@/lib/stripe/refunds')

const settle = (target: number) =>
  settleCreatorShare({ orderId: 'o1', target, currency: 'eur', destination: 'acct_1', chargeId: 'ch_1' })

beforeEach(() => {
  fake.transfers = [{ id: 'tr_1', amount: 1387, amount_reversed: 0 }]
  fake.created = []
  fake.reversals = []
})

describe('settleCreatorShare (D26)', () => {
  it('reverses the difference when the creator holds too much', async () => {
    await settle(1022)
    expect(fake.reversals).toEqual([{ id: 'tr_1', amount: 365, key: 'reversal_tr_1_0_365' }])
    expect(fake.created).toEqual([])
  })

  it('does nothing when the creator already holds the target (a repeat)', async () => {
    await settle(1022)
    await settle(1022)
    expect(fake.reversals).toHaveLength(1)
  })

  it('a second refund reverses only what is new, under a new key', async () => {
    await settle(1022)
    await settle(693)
    expect(fake.reversals[1]).toEqual({ id: 'tr_1', amount: 329, key: 'reversal_tr_1_365_329' })
  })

  it('sends a new transfer tied to the charge when the creator holds too little (dispute won)', async () => {
    fake.transfers[0]!.amount_reversed = 1387
    await settle(1387)
    expect(fake.created).toEqual([
      {
        params: expect.objectContaining({
          amount: 1387,
          destination: 'acct_1',
          source_transaction: 'ch_1',
          transfer_group: 'order_o1',
        }),
        key: 'topup_o1_0_1387',
      },
    ])
  })

  it('reverses across several transfers, fullest first, when one is not enough', async () => {
    fake.transfers = [
      { id: 'tr_1', amount: 1387, amount_reversed: 1387 },
      { id: 'tr_2', amount: 1387, amount_reversed: 0 },
      { id: 'tr_3', amount: 200, amount_reversed: 0 },
    ]
    await settle(0)
    expect(fake.reversals.map((r) => [r.id, r.amount])).toEqual([
      ['tr_2', 1387],
      ['tr_3', 200],
    ])
  })
})

import { describe, expect, it } from 'vitest'
import { calculateSplit, creatorShareAfter, orderStatusAfter } from '@/lib/stripe/split'

describe('calculateSplit', () => {
  it('matches the spec example: €19 in Germany, 10 % fee', () => {
    // 19 % VAT included in €19.00 → €3.03 tax, €15.97 net; fee €1.60; Stripe fee €0.50.
    expect(calculateSplit({ amountTotal: 1900, amountTax: 303, feeBps: 1000, stripeFee: 50 })).toEqual({
      netExclTax: 1597,
      platformFee: 160,
      stripeFee: 50,
      creatorAmount: 1387,
    })
  })

  it('rounds the platform fee half up to the cent', () => {
    expect(calculateSplit({ amountTotal: 1005, amountTax: 0, feeBps: 1000, stripeFee: 0 }).platformFee).toBe(101)
    expect(calculateSplit({ amountTotal: 1004, amountTax: 0, feeBps: 1000, stripeFee: 0 }).platformFee).toBe(100)
  })

  it('always adds up: creator + fee + Stripe fee = net', () => {
    for (const [total, tax, bps, fee] of [
      [1900, 303, 1000, 50],
      [699, 112, 1250, 35],
      [12345, 1971, 333, 211],
    ] as const) {
      const s = calculateSplit({ amountTotal: total, amountTax: tax, feeBps: bps, stripeFee: fee })
      expect(s.creatorAmount + s.platformFee + s.stripeFee).toBe(s.netExclTax)
    }
  })

  it('handles zero-tax countries', () => {
    expect(calculateSplit({ amountTotal: 1900, amountTax: 0, feeBps: 1000, stripeFee: 50 })).toMatchObject({
      netExclTax: 1900,
      platformFee: 190,
      creatorAmount: 1660,
    })
  })

  it('handles a 0 % platform fee', () => {
    expect(calculateSplit({ amountTotal: 1900, amountTax: 303, feeBps: 0, stripeFee: 50 }).creatorAmount).toBe(1547)
  })

  it('gives nothing to transfer for a 100 % discount', () => {
    expect(calculateSplit({ amountTotal: 0, amountTax: 0, feeBps: 1000, stripeFee: 0 })).toEqual({
      netExclTax: 0,
      platformFee: 0,
      stripeFee: 0,
      creatorAmount: 0,
    })
  })

  it('never goes below 0 when fees exceed the net (tiny discounted price)', () => {
    expect(calculateSplit({ amountTotal: 30, amountTax: 5, feeBps: 1000, stripeFee: 26 }).creatorAmount).toBe(0)
  })

  it('refuses impossible input', () => {
    expect(() => calculateSplit({ amountTotal: 100, amountTax: 200, feeBps: 1000, stripeFee: 0 })).toThrow(RangeError)
    expect(() => calculateSplit({ amountTotal: 10.5, amountTax: 0, feeBps: 1000, stripeFee: 0 })).toThrow(RangeError)
    expect(() => calculateSplit({ amountTotal: 100, amountTax: 0, feeBps: 10_001, stripeFee: 0 })).toThrow(RangeError)
    expect(() => calculateSplit({ amountTotal: 100, amountTax: 0, feeBps: 1000, stripeFee: -1 })).toThrow(RangeError)
  })
})

describe('creatorShareAfter (D26)', () => {
  const share = (taken: number, creatorAmount = 1387, amountTotal = 1900) =>
    creatorShareAfter({ creatorAmount, amountTotal, taken })

  it.each([
    [0, 1387], // nothing back
    [1900, 0], // full refund
    [950, 693], // half: 1387 − round(693.5)
    [500, 1022], // 1387 − round(365.0)
    [1, 1386], // a cent back still takes a rounded cent
    [3000, 0], // more than the total (refund + dispute) can't go below 0
    [-5, 1387], // nonsense stays at the full share
  ])('taken %i → %i', (taken, expected) => {
    expect(share(taken)).toBe(expected)
  })

  it('two partial refunds add up to the same as one', () => {
    expect(share(500 + 450)).toBe(share(950))
  })

  it('a free order keeps its (zero) share', () => {
    expect(share(0, 0, 0)).toBe(0)
  })
})

describe('orderStatusAfter (D26)', () => {
  const status = (refunded: number, dispute: { status: string; held: number } | null = null) =>
    orderStatusAfter({ amountTotal: 1900, refunded, dispute })

  it.each([
    [0, null, 'paid'],
    [500, null, 'partially_refunded'],
    [1900, null, 'refunded'],
    [0, { status: 'needs_response', held: 1900 }, 'disputed'],
    [0, { status: 'warning_needs_response', held: 0 }, 'disputed'],
    [0, { status: 'under_review', held: 1900 }, 'disputed'],
    [0, { status: 'lost', held: 1900 }, 'dispute_lost'],
    [1900, { status: 'lost', held: 1900 }, 'dispute_lost'],
    [0, { status: 'won', held: 0 }, 'paid'],
    [500, { status: 'won', held: 0 }, 'partially_refunded'],
    [0, { status: 'warning_closed', held: 0 }, 'paid'],
  ] as const)('refunded %i, dispute %j → %s', (refunded, dispute, expected) => {
    expect(status(refunded, dispute)).toBe(expected)
  })
})

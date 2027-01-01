/**
 * Who gets what from one payment (spec: Stripe integration, "Money math"). Pure, integer cents.
 *
 *   net excl. tax  = total - tax
 *   platform fee   = round(net × fee_bps / 10000)
 *   creator amount = net - platform fee - Stripe fee   (never below 0)
 *   platform keeps = tax (to remit) + platform fee (+ whatever covers the Stripe fee)
 */
export type Split = { netExclTax: number; platformFee: number; stripeFee: number; creatorAmount: number }

export function calculateSplit({
  amountTotal,
  amountTax,
  feeBps,
  stripeFee,
}: {
  amountTotal: number
  amountTax: number
  feeBps: number
  stripeFee: number
}): Split {
  for (const [name, value] of Object.entries({ amountTotal, amountTax, feeBps, stripeFee })) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError(`${name} must be a whole number ≥ 0`)
  }
  if (amountTax > amountTotal) throw new RangeError('amountTax is larger than amountTotal')
  if (feeBps > 10_000) throw new RangeError('feeBps is above 100 %')

  const netExclTax = amountTotal - amountTax
  const platformFee = Math.round((netExclTax * feeBps) / 10_000)
  const creatorAmount = Math.max(0, netExclTax - platformFee - stripeFee)
  return { netExclTax, platformFee, stripeFee, creatorAmount }
}

/**
 * The creator's share once money has gone back to the buyer (DECISIONS D26): the same fraction
 * of their share as of the payment. `taken` = refunded + held by an open or lost dispute.
 */
export function creatorShareAfter({
  creatorAmount,
  amountTotal,
  taken,
}: {
  creatorAmount: number
  amountTotal: number
  taken: number
}): number {
  if (amountTotal <= 0) return creatorAmount
  const fraction = Math.min(Math.max(taken, 0), amountTotal) / amountTotal
  return creatorAmount - Math.round(creatorAmount * fraction)
}

export type DisputeState = { status: string; held: number }

/** Where a paid order stands after refunds and disputes: the strongest state wins. */
export function orderStatusAfter({
  amountTotal,
  refunded,
  dispute,
}: {
  amountTotal: number
  refunded: number
  dispute: DisputeState | null
}): 'paid' | 'partially_refunded' | 'refunded' | 'disputed' | 'dispute_lost' {
  if (dispute?.status === 'lost') return 'dispute_lost'
  if (dispute && !CLOSED_DISPUTES.has(dispute.status)) return 'disputed'
  if (refunded > 0 && refunded >= amountTotal) return 'refunded'
  if (refunded > 0) return 'partially_refunded'
  return 'paid'
}

/** Dispute statuses that leave the order as it was (won, inquiry closed, prevented). */
const CLOSED_DISPUTES = new Set(['won', 'warning_closed', 'prevented'])

/** Stripe's smallest charge in EUR. A discounted price must be 0 or at least this (D28). */
export const MIN_CHARGE_CENTS = 50

/** What the buyer pays after a percent-off code, rounded like Stripe (VAT stays included). */
export function priceAfterDiscount(priceCents: number, percentOff: number): number {
  return priceCents - Math.round((priceCents * percentOff) / 100)
}

/** Stripe can charge it: free, or at least the minimum charge. */
export const isChargeable = (cents: number) => cents === 0 || cents >= MIN_CHARGE_CENTS

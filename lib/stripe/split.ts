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

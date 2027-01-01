import 'server-only'
import type { DisputeState } from './split'
import { stripe } from './client'

/** Stripe calls for refunds and disputes (spec: Stripe integration § 5, 6; DECISIONS D26). */

export type ChargeState = { refunded: number; dispute: DisputeState | null }

/**
 * What has gone back to the buyer, read fresh from Stripe: the refunded total and the charge's
 * dispute, if any. `held` is what the dispute currently takes from the platform, summed from its
 * balance transactions (withdrawn when opened, reinstated when won; none for inquiries).
 */
export async function readChargeState(chargeId: string): Promise<ChargeState> {
  const [charge, disputes] = await Promise.all([
    stripe().charges.retrieve(chargeId),
    stripe().disputes.list({ charge: chargeId, limit: 1 }),
  ])
  const dispute = disputes.data[0]
  return {
    refunded: charge.amount_refunded,
    dispute: dispute
      ? {
          status: dispute.status,
          held: Math.max(0, -dispute.balance_transactions.reduce((sum, bt) => sum + bt.amount, 0)),
        }
      : null,
  }
}

/**
 * Moves money until the creator holds `target` from this order: reverses transfers when they hold
 * more, sends a new transfer when they hold less (a won dispute). What they hold is read from the
 * order's transfers, so a repeat finds nothing to do. Each idempotency key includes the amount
 * before the change, so a retried call can't move money twice.
 */
export async function settleCreatorShare(s: {
  orderId: string
  target: number
  currency: string
  destination: string
  chargeId: string
}): Promise<void> {
  const transfers = await stripe()
    .transfers.list({ transfer_group: `order_${s.orderId}`, limit: 100 })
    .autoPagingToArray({ limit: 1000 })
  const held = transfers.reduce((sum, t) => sum + t.amount - t.amount_reversed, 0)

  if (held < s.target) {
    await stripe().transfers.create(
      {
        amount: s.target - held,
        currency: s.currency,
        destination: s.destination,
        source_transaction: s.chargeId,
        transfer_group: `order_${s.orderId}`,
        metadata: { order_id: s.orderId },
      },
      { idempotencyKey: `topup_${s.orderId}_${held}_${s.target}` },
    )
    return
  }

  let excess = held - s.target
  for (const t of transfers.toSorted((a, b) => b.amount - b.amount_reversed - (a.amount - a.amount_reversed))) {
    if (excess <= 0) break
    const amount = Math.min(excess, t.amount - t.amount_reversed)
    if (amount <= 0) continue
    await stripe().transfers.createReversal(
      t.id,
      { amount, metadata: { order_id: s.orderId } },
      { idempotencyKey: `reversal_${t.id}_${t.amount_reversed}_${amount}` },
    )
    excess -= amount
  }
}

/**
 * Refunds part or all of an order's charge. The webhook then applies it (D26). The key includes
 * what was refunded before, so a double click refunds once.
 */
export async function refundCharge(r: {
  orderId: string
  chargeId: string
  amount: number
  refundedBefore: number
}): Promise<void> {
  await stripe().refunds.create(
    { charge: r.chargeId, amount: r.amount, reason: 'requested_by_customer', metadata: { order_id: r.orderId } },
    { idempotencyKey: `refund_${r.orderId}_${r.refundedBefore}_${r.amount}` },
  )
}

import type Stripe from 'stripe'

export type PayoutStatus = 'none' | 'action_required' | 'in_review' | 'ready' | 'rejected'

/**
 * Where a creator stands, from their Accounts v2 account (retrieved with
 * `include: ['configuration.recipient', 'requirements']`). DECISIONS D14.
 */
export function payoutStatus(account: Stripe.V2.Core.Account): PayoutStatus {
  const transfers = account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status
  if (transfers === 'active') return 'ready'
  if (transfers === 'rejected' || transfers === 'unsupported') return 'rejected'
  const creatorMustAct = (account.requirements?.entries ?? []).some(
    (e) => e.awaiting_action_from === 'user' && e.minimum_deadline.status !== 'eventually_due',
  )
  return creatorMustAct ? 'action_required' : 'in_review'
}

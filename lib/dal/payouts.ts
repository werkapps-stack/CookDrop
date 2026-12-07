import 'server-only'
import { and, eq, isNull } from 'drizzle-orm'
import { creators } from '@/db/schema'
import { db } from '@/lib/db'
import type { PayoutStatus } from '@/lib/stripe/payout-status'
import type { Owner } from './owner'

export async function getPayoutState(owner: Owner) {
  const [row] = await db
    .select({ accountId: creators.stripeAccountId, status: creators.payoutStatus, country: creators.country })
    .from(creators)
    .where(eq(creators.id, owner.id))
  return row ?? null
}

/**
 * Saves the creator's Stripe account once. Returns the account id now on file, which is the
 * existing one if another request got there first.
 */
export async function saveStripeAccount(owner: Owner, accountId: string, country: string): Promise<string> {
  const [saved] = await db
    .update(creators)
    .set({ stripeAccountId: accountId, country, payoutStatus: 'action_required' })
    .where(and(eq(creators.id, owner.id), isNull(creators.stripeAccountId)))
    .returning({ accountId: creators.stripeAccountId })
  if (saved?.accountId) return saved.accountId
  const current = await getPayoutState(owner)
  return current!.accountId!
}

/** Stores the status Stripe reports for an account (return, "Check again", webhook). */
export async function setPayoutStatus(accountId: string, status: PayoutStatus): Promise<boolean> {
  const rows = await db
    .update(creators)
    .set({ payoutStatus: status })
    .where(eq(creators.stripeAccountId, accountId))
    .returning({ id: creators.id })
  return rows.length > 0
}

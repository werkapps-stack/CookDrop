import 'server-only'
import { setPayoutStatus } from '@/lib/dal/payouts'
import { fetchPayoutStatus } from '@/lib/stripe/connect'

/** Re-reads an account from Stripe and stores its status. Safe to repeat (DECISIONS D14). */
export async function syncPayoutStatus(accountId: string) {
  const status = await fetchPayoutStatus(accountId)
  await setPayoutStatus(accountId, status)
  return status
}

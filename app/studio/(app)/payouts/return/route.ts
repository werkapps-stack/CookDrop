import * as Sentry from '@sentry/nextjs'
import { redirect } from 'next/navigation'
import { requireCreator } from '@/lib/dal/creators'
import { getPayoutState } from '@/lib/dal/payouts'
import { syncPayoutStatus } from '@/lib/payouts'

/** Stripe's return_url. Returning doesn't mean onboarding is complete, so ask Stripe. */
export async function GET() {
  const { creator } = await requireCreator('/studio/payouts')
  const state = await getPayoutState(creator)
  if (state?.accountId) {
    try {
      await syncPayoutStatus(state.accountId)
    } catch (error) {
      Sentry.captureException(error)
      redirect('/studio/payouts?error=stripe')
    }
  }
  redirect('/studio/payouts')
}

import * as Sentry from '@sentry/nextjs'
import { redirect } from 'next/navigation'
import { requireCreator } from '@/lib/dal/creators'
import { getPayoutState } from '@/lib/dal/payouts'
import { onboardingLink } from '@/lib/stripe/connect'

/** Stripe's refresh_url: the link expired or was used, so make a new one and continue. */
export async function GET() {
  const { creator } = await requireCreator('/studio/payouts')
  const state = await getPayoutState(creator)
  if (!state?.accountId) redirect('/studio/payouts')
  let url: string
  try {
    url = await onboardingLink(state.accountId)
  } catch (error) {
    Sentry.captureException(error)
    redirect('/studio/payouts?error=stripe')
  }
  redirect(url)
}

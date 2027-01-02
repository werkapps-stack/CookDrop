'use server'

import * as Sentry from '@sentry/nextjs'
import { redirect } from 'next/navigation'
import { PAYOUT_COUNTRIES, type PayoutCountry } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'
import { getPayoutState, saveStripeAccount } from '@/lib/dal/payouts'
import { rateLimit } from '@/lib/dal/rate-limit'
import { syncPayoutStatus } from '@/lib/payouts'
import { createRecipientAccount, dashboardLink, onboardingLink } from '@/lib/stripe/connect'

/**
 * Payout actions redirect (to Stripe, or back with ?error=), so they work as plain forms.
 * Stripe errors are reported to Sentry and shown as a friendly message.
 */

const NEXT = '/studio/payouts'
const fail = (error: string): never => redirect(`${NEXT}?error=${error}`)

async function guarded<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (error) {
    Sentry.captureException(error)
    return fail('stripe')
  }
}

/** Creates the Stripe account on first use, then opens hosted onboarding (also "Finish setup"). */
export async function startPayoutsAction(formData: FormData): Promise<void> {
  const { viewer, creator } = await requireCreator(NEXT)
  if (!(await rateLimit(`payouts:${creator.id}`, 20, 60 * 60))) fail('rateLimited')
  const state = await getPayoutState(creator)
  let accountId = state?.accountId ?? null

  if (!accountId) {
    const country = String(formData.get('country'))
    if (!PAYOUT_COUNTRIES.includes(country as PayoutCountry)) fail('countryInvalid')
    const created = await guarded(() =>
      createRecipientAccount({
        id: creator.id,
        displayName: creator.displayName,
        email: viewer.email,
        country: country as PayoutCountry,
      }),
    )
    accountId = await saveStripeAccount(creator, created, country)
  }
  const id = accountId
  redirect(await guarded(() => onboardingLink(id)))
}

export async function checkPayoutsAction(): Promise<void> {
  const { creator } = await requireCreator(NEXT)
  const state = await getPayoutState(creator)
  if (!state?.accountId) redirect(NEXT)
  if (!(await rateLimit(`payouts:${creator.id}`, 20, 60 * 60))) fail('rateLimited')
  const id = state.accountId
  await guarded(() => syncPayoutStatus(id))
  redirect(NEXT)
}

export async function openDashboardAction(): Promise<void> {
  const { creator } = await requireCreator(NEXT)
  const state = await getPayoutState(creator)
  if (!state?.accountId) redirect(NEXT)
  const id = state.accountId
  redirect(await guarded(() => dashboardLink(id)))
}

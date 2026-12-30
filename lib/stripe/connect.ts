import 'server-only'
import type { PayoutCountry } from '@/lib/config'
import { stripe } from './client'
import { payoutStatus, type PayoutStatus } from './payout-status'

/** Stripe calls for creator payouts (spec: Stripe integration § 1). */

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL!

/** Recipient account that can receive transfers. Idempotent per creator, so double taps make one account. */
export async function createRecipientAccount(creator: {
  id: string
  displayName: string
  email: string
  country: PayoutCountry
}): Promise<string> {
  const account = await stripe().v2.core.accounts.create(
    {
      display_name: creator.displayName,
      contact_email: creator.email,
      dashboard: 'express',
      defaults: { responsibilities: { fees_collector: 'application', losses_collector: 'application' } },
      identity: { country: creator.country, entity_type: 'individual' },
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
      metadata: { creator_id: creator.id },
    },
    { idempotencyKey: `account_${creator.id}` },
  )
  return account.id
}

/** Hosted onboarding. Stripe sends the creator back to `return`, or to `refresh` if the link expired. */
export async function onboardingLink(accountId: string): Promise<string> {
  const link = await stripe().v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: 'account_onboarding',
      // No `configurations` here: removed from the API in 2026 (DECISIONS D14). Stripe collects
      // what the account's requested capabilities need.
      account_onboarding: {
        refresh_url: `${appUrl()}/studio/payouts/refresh`,
        return_url: `${appUrl()}/studio/payouts/return`,
      },
    },
  })
  return link.url
}

/** Express Dashboard (v2: an account link with the `account_dashboard` use case). */
export async function dashboardLink(accountId: string): Promise<string> {
  const link = await stripe().v2.core.accountLinks.create({
    account: accountId,
    use_case: { type: 'account_dashboard', account_dashboard: { refresh_url: `${appUrl()}/studio/payouts` } },
  })
  return link.url
}

export async function fetchPayoutStatus(accountId: string): Promise<PayoutStatus> {
  const account = await stripe().v2.core.accounts.retrieve(accountId, {
    include: ['configuration.recipient', 'requirements'],
  })
  return payoutStatus(account)
}

/**
 * Closes a creator's payout account when they delete their Cookdrop account. An account Stripe no
 * longer has counts as closed. Anything else (e.g. money still on its way to the creator) throws,
 * so the deletion stops and nothing is lost.
 */
export async function closeRecipientAccount(accountId: string): Promise<void> {
  try {
    await stripe().v2.core.accounts.close(accountId, { applied_configurations: ['recipient'] })
  } catch (error) {
    if ((error as { code?: string }).code === 'resource_missing') return
    throw error
  }
}

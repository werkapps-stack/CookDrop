import * as Sentry from '@sentry/nextjs'
import { env } from '@/lib/env'
import { syncPayoutStatus } from '@/lib/payouts'
import { stripe } from '@/lib/stripe/client'

/**
 * Accounts v2 thin events (DECISIONS D11, D14). Each relevant event just re-reads the account,
 * so duplicates and out-of-order delivery are harmless. Errors return 500 so Stripe retries.
 */
/** Destination events to subscribe to in the Stripe Dashboard (docs/DEPLOY.md). */
const ACCOUNT_EVENTS = new Set<string>([
  'v2.core.account.updated',
  'v2.core.account.closed',
  'v2.core.account[requirements].updated',
  'v2.core.account[configuration.recipient].updated',
  'v2.core.account[configuration.recipient].capability_status_updated',
])

export async function POST(request: Request) {
  const secret = env.STRIPE_CONNECT_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret || !signature) return new Response('Not configured', { status: 400 })

  const body = await request.text()
  let event
  try {
    event = stripe().parseEventNotification(body, signature, secret)
  } catch {
    return new Response('Bad signature', { status: 400 })
  }

  const related = 'related_object' in event ? event.related_object : null
  const accountId = related && 'id' in related && typeof related.id === 'string' ? related.id : null
  if (ACCOUNT_EVENTS.has(event.type) && accountId?.startsWith('acct_')) {
    try {
      await syncPayoutStatus(accountId)
    } catch (error) {
      Sentry.captureException(error, { tags: { stripe_event: event.type } })
      return new Response('Retry later', { status: 500 })
    }
  }
  return new Response('ok')
}

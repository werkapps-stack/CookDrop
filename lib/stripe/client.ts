import 'server-only'
import Stripe from 'stripe'
import { env } from '@/lib/env'

let client: Stripe | undefined

/** The platform's Stripe client (API version pinned by the SDK, DECISIONS D14). */
export function stripe(): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set (see .env.example)')
  client ??= new Stripe(env.STRIPE_SECRET_KEY, { appInfo: { name: 'Cookdrop' } })
  return client
}

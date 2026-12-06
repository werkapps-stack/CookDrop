import * as Sentry from '@sentry/nextjs'
import { sentryOptions } from '@/lib/sentry-scrub'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Fails startup with a readable list if any required variable is missing.
    await import('@/lib/env')
    Sentry.init(sentryOptions)
  }
}

export const onRequestError = Sentry.captureRequestError

import type { ErrorEvent } from '@sentry/nextjs'

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

/** Spec: never log emails in full. Masks email addresses in messages and exceptions. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.message) event.message = event.message.replace(EMAIL, '[email]')
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = ex.value.replace(EMAIL, '[email]')
  }
  delete event.user
  return event
}

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  sendDefaultPii: false,
  tracesSampleRate: 0.1,
  beforeSend: scrubEvent,
}

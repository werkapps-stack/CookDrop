import type { ErrorEvent } from '@sentry/nextjs'
import { describe, expect, it } from 'vitest'
import { scrubEvent } from '@/lib/sentry-scrub'

describe('scrubEvent', () => {
  it('masks emails and drops the user', () => {
    const event = scrubEvent({
      type: undefined,
      message: 'failed for marie@example.com',
      exception: { values: [{ value: 'no user Buyer.One+x@mail.de' }] },
      user: { email: 'marie@example.com' },
    } as ErrorEvent)
    expect(event.message).toBe('failed for [email]')
    expect(event.exception?.values?.[0]?.value).toBe('no user [email]')
    expect(event.user).toBeUndefined()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('env', () => {
  it('lists every missing variable', async () => {
    vi.stubEnv('DATABASE_URL', '')
    vi.stubEnv('BETTER_AUTH_SECRET', 'short')
    await expect(import('@/lib/env')).rejects.toThrow(/DATABASE_URL[\s\S]*BETTER_AUTH_SECRET/)
  })

  it('requires SMTP settings in a deployed production build', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('E2E_TEST_MODE', '')
    vi.stubEnv('MAIL_HOST', '')
    await expect(import('@/lib/env')).rejects.toThrow(/MAIL_HOST: not set[\s\S]*MAIL_USERNAME[\s\S]*MAIL_PASSWORD/)
  })

  it('refuses a live Stripe key (test mode only)', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_live_abc123')
    await expect(import('@/lib/env')).rejects.toThrow(/STRIPE_SECRET_KEY: must be a Stripe test key/)
  })

  it('requires Stripe secrets in a deployed production build', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('E2E_TEST_MODE', '')
    vi.stubEnv('STRIPE_SECRET_KEY', '')
    vi.stubEnv('STRIPE_CONNECT_WEBHOOK_SECRET', '')
    await expect(import('@/lib/env')).rejects.toThrow(/STRIPE_SECRET_KEY[\s\S]*STRIPE_CONNECT_WEBHOOK_SECRET/)
  })

  it('treats blank values as not set, so blank optional ones are fine', async () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '')
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '  ')
    const { env } = await import('@/lib/env')
    expect(env.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined()
  })

  it('reports blank required values as not set', async () => {
    vi.stubEnv('MAIL_FROM_ADDRESS', '')
    await expect(import('@/lib/env')).rejects.toThrow('MAIL_FROM_ADDRESS: not set')
  })

  it('parses a valid environment', async () => {
    const { env } = await import('@/lib/env')
    expect(env.NEXT_PUBLIC_APP_URL).toMatch(/^http/)
  })
})

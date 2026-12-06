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

  it('requires a Resend key in a deployed production build', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('E2E_TEST_MODE', '')
    vi.stubEnv('RESEND_API_KEY', '')
    await expect(import('@/lib/env')).rejects.toThrow(/RESEND_API_KEY/)
  })

  it('parses a valid environment', async () => {
    const { env } = await import('@/lib/env')
    expect(env.NEXT_PUBLIC_APP_URL).toMatch(/^http/)
  })
})

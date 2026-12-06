import 'server-only'
import { z } from 'zod'

/**
 * Server environment, validated once at startup (see instrumentation.ts).
 * Add a variable here in the milestone that first needs it, and to .env.example.
 */
// E2E_TEST_MODE: production build run by the test suite (CI and local), which reads mail from .outbox/.
const isDeployed = process.env.NODE_ENV === 'production' && process.env.E2E_TEST_MODE !== 'true'

const schema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
  EMAIL_FROM: z.string().min(3),
  // Without a key, emails go to the local outbox (development and E2E test builds only).
  RESEND_API_KEY: isDeployed ? z.string().startsWith('re_') : z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.url().optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().optional(),
})

function parseEnv() {
  const result = schema.safeParse(process.env)
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid or missing environment variables:\n${lines.join('\n')}`)
  }
  return result.data
}

export const env = parseEnv()

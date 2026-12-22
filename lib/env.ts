import 'server-only'
import { z } from 'zod'

/**
 * Server environment, validated once at startup (see instrumentation.ts).
 * Add a variable here in the milestone that first needs it, and to .env.example.
 */
// E2E_TEST_MODE: production build run by the test suite (CI and local), which reads mail from .outbox/.
const isDeployed = process.env.NODE_ENV === 'production' && process.env.E2E_TEST_MODE !== 'true'

const stripeTestKey = z.string().regex(/^(sk|rk)_test_\w+$/, 'must be a Stripe test key (sk_test_… or rk_test_…)')

const schema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
  DATABASE_URL: z.url(),
  BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
  EMAIL_FROM: z.string().min(3),
  // Without a key, emails go to the local outbox (development and E2E test builds only).
  RESEND_API_KEY: isDeployed ? z.string().startsWith('re_') : z.string().optional(),
  // Object storage (S3 API): Hetzner Object Storage in production, SeaweedFS locally and in CI.
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_PUBLIC_BUCKET: z.string().min(3),
  NEXT_PUBLIC_ASSETS_URL: z.url(),
  // Test mode only until go-live: a live key is refused here on purpose (DECISIONS D14).
  STRIPE_SECRET_KEY: isDeployed ? stripeTestKey : stripeTestKey.optional(),
  // Signing secret of the Accounts v2 event destination (thin events).
  STRIPE_CONNECT_WEBHOOK_SECRET: isDeployed ? z.string().startsWith('whsec_') : z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.url().optional(),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().optional(),
})

function parseEnv() {
  // `NAME=` (copied from .env.example and not filled in) counts as not set.
  const values = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v?.trim()))
  const result = schema.safeParse(values)
  if (!result.success) {
    const lines = result.error.issues.map((i) =>
      values[String(i.path[0])] === undefined
        ? `  - ${i.path.join('.')}: not set`
        : `  - ${i.path.join('.')}: ${i.message}`,
    )
    throw new Error(`Invalid or missing environment variables:\n${lines.join('\n')}`)
  }
  return result.data
}

export const env = parseEnv()

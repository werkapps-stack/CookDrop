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
  // Email over SMTP (DECISIONS D18), Laravel-style names. Without MAIL_HOST, emails go to the
  // local outbox: development and E2E test builds only.
  MAIL_HOST: isDeployed ? z.string().min(1) : z.string().optional(),
  MAIL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  MAIL_USERNAME: isDeployed ? z.string().min(1) : z.string().optional(),
  MAIL_PASSWORD: isDeployed ? z.string().min(1) : z.string().optional(),
  // tls = STARTTLS (usually port 587), ssl = implicit TLS (usually port 465).
  MAIL_ENCRYPTION: z.enum(['tls', 'ssl']).default('tls'),
  MAIL_FROM_ADDRESS: z.email(),
  MAIL_FROM_NAME: z.string().min(1).default('Cookdrop'),
  // Object storage (S3 API, DECISIONS D17). Same names as the shared AWS bucket's other apps.
  // Production: AWS, files under STORAGE_PREFIX/. Locally and in CI: SeaweedFS via AWS_ENDPOINT.
  AWS_ACCESS_KEY_ID: z.string().min(1),
  AWS_SECRET_ACCESS_KEY: z.string().min(1),
  AWS_DEFAULT_REGION: z.string().min(1),
  AWS_BUCKET: z.string().min(3),
  AWS_ENDPOINT: z.url().optional(),
  AWS_USE_PATH_STYLE_ENDPOINT: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  STORAGE_PREFIX: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and dashes')
    .default('cookdrop'),
  // Test mode only until go-live: a live key is refused here on purpose (DECISIONS D14).
  STRIPE_SECRET_KEY: isDeployed ? stripeTestKey : stripeTestKey.optional(),
  // Signing secret of the checkout event destination (snapshot events, /api/stripe/webhook).
  STRIPE_WEBHOOK_SECRET: isDeployed ? z.string().startsWith('whsec_') : z.string().optional(),
  // Signing secret of the Accounts v2 event destination (thin events).
  STRIPE_CONNECT_WEBHOOK_SECRET: isDeployed ? z.string().startsWith('whsec_') : z.string().optional(),
  // Shared with the Ploi scheduler for /api/cron/<job> (DECISIONS D29). Without it, cron is refused.
  CRON_SECRET: isDeployed ? z.string().min(32, 'must be at least 32 characters') : z.string().min(32).optional(),
  // AI recipe import (DECISIONS D30). Optional everywhere: without it the import panel says so.
  ANTHROPIC_API_KEY: z.string().startsWith('sk-ant-').optional(),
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

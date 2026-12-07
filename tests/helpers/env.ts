/** Environment for DB tests and the E2E server. Matches scripts/db-setup.sql run with the local passwords. */
export const TEST_PORT = 3100

export const testEnv = {
  NEXT_PUBLIC_APP_URL: `http://localhost:${TEST_PORT}`,
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://cookdrop_app:app_local@localhost:5432/cookdrop_test',
  DATABASE_MIGRATE_URL:
    process.env.TEST_DATABASE_MIGRATE_URL ?? 'postgres://cookdrop_owner:owner_local@localhost:5432/cookdrop_test',
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  EMAIL_FROM: 'Cookdrop <hello@cookdrop.app>',
  E2E_TEST_MODE: 'true',
  // Never called in tests: Stripe requests are mocked (unit) or skipped (E2E seeds payout states).
  STRIPE_SECRET_KEY: 'sk_test_cookdrop_tests',
  STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_cookdrop_tests',
  S3_ENDPOINT: process.env.TEST_S3_ENDPOINT ?? 'http://127.0.0.1:8333',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY_ID: 'dev',
  S3_SECRET_ACCESS_KEY: 'dev',
  S3_PUBLIC_BUCKET: 'cookdrop-test',
  NEXT_PUBLIC_ASSETS_URL: `${process.env.TEST_S3_ENDPOINT ?? 'http://127.0.0.1:8333'}/cookdrop-test`,
}

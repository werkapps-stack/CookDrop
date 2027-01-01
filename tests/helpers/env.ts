/** Environment for DB tests and the E2E server. Matches scripts/db-setup.sql run with the local passwords. */
export const TEST_PORT = 3100

export const testEnv = {
  NEXT_PUBLIC_APP_URL: `http://localhost:${TEST_PORT}`,
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://cookdrop_app:app_local@localhost:5432/cookdrop_test',
  DATABASE_MIGRATE_URL:
    process.env.TEST_DATABASE_MIGRATE_URL ?? 'postgres://cookdrop_owner:owner_local@localhost:5432/cookdrop_test',
  BETTER_AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  MAIL_FROM_ADDRESS: 'hi@cookdrop.app',
  E2E_TEST_MODE: 'true',
  // Never called in tests: Stripe requests are mocked (unit) or skipped (E2E seeds payout states).
  STRIPE_SECRET_KEY: 'sk_test_cookdrop_tests',
  STRIPE_WEBHOOK_SECRET: 'whsec_cookdrop_checkout_tests',
  STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_cookdrop_tests',
  CRON_SECRET: 'cron-secret-for-tests-at-least-32-characters',
  AWS_ENDPOINT: process.env.TEST_AWS_ENDPOINT ?? 'http://127.0.0.1:8333',
  AWS_USE_PATH_STYLE_ENDPOINT: 'true',
  AWS_DEFAULT_REGION: 'us-east-1',
  AWS_ACCESS_KEY_ID: 'dev',
  AWS_SECRET_ACCESS_KEY: 'dev',
  AWS_BUCKET: 'cookdrop-test',
}

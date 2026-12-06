import { defineConfig, devices } from '@playwright/test'
import { TEST_PORT, testEnv } from './tests/helpers/env'

/** E2E runs against a production build on the test database (see tests/helpers/env.ts). */
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: testEnv.NEXT_PUBLIC_APP_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${TEST_PORT}`,
    url: testEnv.NEXT_PUBLIC_APP_URL,
    env: testEnv,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
})

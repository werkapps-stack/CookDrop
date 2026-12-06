import path from 'node:path'
import { defineConfig } from 'vitest/config'
import { testEnv } from './tests/helpers/env'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname),
      'server-only': path.resolve(import.meta.dirname, 'tests/helpers/empty.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/db/**/*.test.ts'],
    env: { ...testEnv, NODE_ENV: 'test' },
    globalSetup: ['tests/helpers/vitest-setup.ts'],
    // DB tests share one database; files run one after another.
    fileParallelism: false,
  },
})

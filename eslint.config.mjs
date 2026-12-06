import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Architecture rule 1 (PLAN.md): only the DAL and lib/auth.ts touch the database.
    files: ['**/*.{ts,tsx}'],
    ignores: [
      'lib/dal/**',
      'lib/auth.ts',
      'lib/db/**',
      'db/**',
      'drizzle.config.ts',
      'tests/**',
      'scripts/**',
      'playwright.config.ts',
      'vitest.config.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/lib/db', '@/lib/db/*'], message: 'Database access goes through lib/dal (PLAN.md rule 1).' },
            { group: ['drizzle-orm', 'drizzle-orm/*', 'postgres'], message: 'Database access goes through lib/dal.' },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
    },
  },
  {
    // Playwright fixtures take a `use` callback that isn't React's.
    files: ['tests/e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'db/migrations/**', 'playwright-report/**']),
])

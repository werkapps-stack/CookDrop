import { existsSync } from 'node:fs'
import { defineConfig } from 'drizzle-kit'

// Migrations run as the owner role (DECISIONS D2); the app connects as cookdrop_app.
// .env.local in development, .env on the Ploi server; CI passes variables directly.
for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file)
const url = process.env.DATABASE_MIGRATE_URL
if (!url) throw new Error('DATABASE_MIGRATE_URL is not set')

export default defineConfig({
  dialect: 'postgresql',
  schema: './db/schema.ts',
  out: './db/migrations',
  casing: 'snake_case',
  dbCredentials: { url },
  strict: true,
  verbose: true,
})

/**
 * Applies pending migrations as the owner role (DECISIONS D2). Replaces `drizzle-kit migrate`,
 * which hides connection and SQL errors behind its spinner. Same migrations, same tracking table.
 *   npm run db:migrate
 */
import { existsSync } from 'node:fs'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file)
const url = process.env.DATABASE_MIGRATE_URL
if (!url) throw new Error('DATABASE_MIGRATE_URL is not set')

let target: string
try {
  const parsed = new URL(url)
  target = `${parsed.hostname}:${parsed.port || 5432}${parsed.pathname}`
} catch {
  // Typical cause: a password with "/", "@", "#" or "?" that isn't percent-encoded.
  console.error('DATABASE_MIGRATE_URL is not a valid URL. Percent-encode special characters in the password.')
  process.exit(1)
}

const sql = postgres(url, { max: 1, connect_timeout: 10, onnotice: () => {} })
try {
  console.log(`Migrating ${target} …`)
  await migrate(drizzle(sql), { migrationsFolder: 'db/migrations' })
  console.log('Migrations applied.')
} catch (error) {
  // Drizzle wraps driver errors ("Failed query: …"); the cause says what actually went wrong.
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  console.error('Migration failed:', cause instanceof Error ? `${cause.message}` : cause)
  process.exitCode = 1
} finally {
  await sql.end()
}

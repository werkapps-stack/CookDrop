import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { testEnv } from './env'

/** Applies all migrations to the test database, then empties every table. */
export async function resetDatabase() {
  const sql = postgres(testEnv.DATABASE_MIGRATE_URL, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(sql), { migrationsFolder: 'db/migrations' })
    const tables = await sql<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`
    if (tables.length > 0) {
      await sql.unsafe(`truncate table ${tables.map((t) => `"${t.tablename}"`).join(', ')} restart identity cascade`)
    }
  } finally {
    await sql.end()
  }
}

/**
 * E2E stand-in for Stripe onboarding: sets where a creator stands with payouts. The real
 * hosted flow is checked by hand with a Stripe test account (PLAN.md, M3).
 */
export async function setPayoutStatusFor(
  handle: string,
  status: 'none' | 'action_required' | 'in_review' | 'ready' | 'rejected',
) {
  const sql = postgres(testEnv.DATABASE_URL, { max: 1 })
  try {
    const accountId = status === 'none' ? null : `acct_e2e${handle.replace(/\W/g, '')}`
    await sql`update creators set payout_status = ${status}, stripe_account_id = ${accountId} where handle = ${handle}`
  } finally {
    await sql.end()
  }
}

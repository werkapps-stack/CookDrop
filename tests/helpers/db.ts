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

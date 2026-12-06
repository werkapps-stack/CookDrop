import 'server-only'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '@/db/schema'
import { env } from '@/lib/env'

// Reuse one pool across hot reloads in development.
const globalForDb = globalThis as unknown as { pgClient?: postgres.Sql }
const client = globalForDb.pgClient ?? postgres(env.DATABASE_URL, { max: 10 })
if (process.env.NODE_ENV !== 'production') globalForDb.pgClient = client

export const db = drizzle(client, { schema, casing: 'snake_case' })
export type Db = typeof db

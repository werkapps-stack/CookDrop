import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { rateLimits } from '@/db/schema'
import { db } from '@/lib/db'

/**
 * Fixed-window rate limit in one atomic statement (DECISIONS D6).
 * Returns true if the call is allowed. Keys are hashed, so emails never land in the table.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  key = createHash('sha256').update(key).digest('hex')
  const expired = sql`${rateLimits.windowStart} < now() - make_interval(secs => ${windowSeconds})`
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${expired} then now() else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count })
  return row !== undefined && row.count <= limit
}

/** Client IP as set by nginx (X-Real-IP). Never trust client-supplied X-Forwarded-For chains. */
export async function clientIp(): Promise<string> {
  return (await headers()).get('x-real-ip') ?? 'local'
}

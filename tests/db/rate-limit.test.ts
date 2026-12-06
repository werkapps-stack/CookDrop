import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { rateLimits } from '@/db/schema'
import { rateLimit } from '@/lib/dal/rate-limit'
import { db } from '@/lib/db'

describe('rateLimit', () => {
  it('allows up to the limit, then blocks', async () => {
    const key = `test:${crypto.randomUUID()}`
    const results = []
    for (let i = 0; i < 4; i++) results.push(await rateLimit(key, 3, 60))
    expect(results).toEqual([true, true, true, false])
  })

  it('opens a new window once the old one expires', async () => {
    const key = `test:${crypto.randomUUID()}`
    await rateLimit(key, 1, 60)
    expect(await rateLimit(key, 1, 60)).toBe(false)
    await db.update(rateLimits).set({ windowStart: sql`now() - interval '2 minutes'` })
    expect(await rateLimit(key, 1, 60)).toBe(true)
  })

  it('counts concurrent calls exactly', async () => {
    const key = `test:${crypto.randomUUID()}`
    const results = await Promise.all(Array.from({ length: 10 }, () => rateLimit(key, 5, 60)))
    expect(results.filter(Boolean)).toHaveLength(5)
  })

  it('stores hashed keys only', async () => {
    await rateLimit('login:email:marie@example.com', 5, 60)
    const rows = await db.select({ key: rateLimits.key }).from(rateLimits)
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.key))).toBe(true)
  })
})

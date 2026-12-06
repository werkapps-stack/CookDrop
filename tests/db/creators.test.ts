import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { creators, user } from '@/db/schema'
import { claimHandle } from '@/lib/dal/creators'
import type { Viewer } from '@/lib/dal/viewer'
import { db } from '@/lib/db'

async function newViewer(role: Viewer['role'] = 'buyer'): Promise<Viewer> {
  const email = `${crypto.randomUUID()}@test.cookdrop.app`
  const [row] = await db.insert(user).values({ email, role }).returning({ id: user.id })
  return { id: row!.id, email, role }
}

describe('claimHandle', () => {
  it('creates the storefront and makes the buyer a creator', async () => {
    const viewer = await newViewer()
    expect(await claimHandle(viewer, { handle: '@Marie.Cooks', displayName: 'Marie' })).toEqual({
      ok: true,
      handle: 'marie.cooks',
    })
    const saved = await db.query.user.findFirst({ where: eq(user.id, viewer.id) })
    expect(saved?.role).toBe('creator')
  })

  it('rejects a taken handle, case-insensitively', async () => {
    await claimHandle(await newViewer(), { handle: 'taken.handle', displayName: 'A' })
    expect(await claimHandle(await newViewer(), { handle: 'TAKEN.handle', displayName: 'B' })).toEqual({
      ok: false,
      error: 'handleTaken',
    })
  })

  it('rejects invalid and reserved handles', async () => {
    const viewer = await newViewer()
    expect(await claimHandle(viewer, { handle: 'no', displayName: 'A' })).toMatchObject({ ok: false })
    expect(await claimHandle(viewer, { handle: 'studio', displayName: 'A' })).toMatchObject({ ok: false })
    expect(await db.query.creators.findFirst({ where: eq(creators.userId, viewer.id) })).toBeUndefined()
  })

  it('allows only one storefront per user', async () => {
    const viewer = await newViewer()
    await claimHandle(viewer, { handle: 'first.one', displayName: 'A' })
    expect(await claimHandle(viewer, { handle: 'second.one', displayName: 'A' })).toEqual({
      ok: false,
      error: 'alreadyCreator',
    })
  })

  it('lets exactly one of two simultaneous claims win', async () => {
    const [a, b] = await Promise.all([newViewer(), newViewer()])
    const results = await Promise.all([
      claimHandle(a, { handle: 'race.handle', displayName: 'A' }),
      claimHandle(b, { handle: 'race.handle', displayName: 'B' }),
    ])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
  })

  it('keeps an admin an admin', async () => {
    const admin = await newViewer('admin')
    await claimHandle(admin, { handle: 'the.admin', displayName: 'Admin' })
    expect((await db.query.user.findFirst({ where: eq(user.id, admin.id) }))?.role).toBe('admin')
  })

  it('enforces the lowercase handle format in the database too', async () => {
    const viewer = await newViewer()
    await expect(db.insert(creators).values({ userId: viewer.id, handle: 'UPPER', displayName: 'X' })).rejects.toThrow()
  })
})

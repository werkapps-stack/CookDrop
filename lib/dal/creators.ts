import 'server-only'
import { and, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { creators, user } from '@/db/schema'
import { db } from '@/lib/db'
import { claimHandleSchema, type ClaimHandleInput } from '@/lib/schemas/creator'
import { requireViewer, type Viewer } from './viewer'

export type ClaimHandleResult =
  { ok: true; handle: string } | { ok: false; error: 'handleTaken' | 'alreadyCreator' | 'handleInvalid' }

/**
 * Creates the viewer's creator profile with a unique handle and makes them a creator.
 * Uniqueness is enforced by the database, so two people racing for one handle can't both win.
 */
export async function claimHandle(viewer: Viewer, input: ClaimHandleInput): Promise<ClaimHandleResult> {
  const parsed = claimHandleSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'handleInvalid' }
  const { handle, displayName } = parsed.data

  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(creators)
      .values({ userId: viewer.id, handle, displayName })
      .onConflictDoNothing()
      .returning({ id: creators.id })

    if (inserted.length === 0) {
      const own = await tx.query.creators.findFirst({ where: eq(creators.userId, viewer.id), columns: { id: true } })
      return { ok: false, error: own ? 'alreadyCreator' : 'handleTaken' }
    }

    // Admins keep their role.
    await tx
      .update(user)
      .set({ role: 'creator' })
      .where(and(eq(user.id, viewer.id), eq(user.role, 'buyer')))
    return { ok: true, handle }
  })
}

/** The viewer's own creator profile (owner view), or null. */
export const getOwnCreator = cache(async (viewer: Viewer) => {
  return (
    (await db.query.creators.findFirst({
      where: eq(creators.userId, viewer.id),
      columns: { id: true, handle: true, displayName: true, status: true, payoutStatus: true, notifyOnSale: true },
    })) ?? null
  )
})

/** Guard for studio pages and actions: signed in and has a storefront. */
export async function requireCreator(next: string) {
  const viewer = await requireViewer(next)
  const creator = await getOwnCreator(viewer)
  if (!creator) redirect('/studio/onboarding')
  return { viewer, creator }
}

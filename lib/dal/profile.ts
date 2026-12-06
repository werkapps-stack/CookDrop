import 'server-only'
import { and, eq, ne } from 'drizzle-orm'
import { creators } from '@/db/schema'
import { db } from '@/lib/db'
import { profileSchema, type ProfileInput } from '@/lib/schemas/profile'
import { deletePublicObject } from '@/lib/storage'
import { ownsPath, type Owner } from './owner'

export async function getOwnProfile(owner: Owner) {
  const [row] = await db
    .select({
      handle: creators.handle,
      displayName: creators.displayName,
      bio: creators.bio,
      avatarPath: creators.avatarPath,
      coverPath: creators.coverPath,
      socials: creators.socials,
      brandColor: creators.brandColor,
    })
    .from(creators)
    .where(eq(creators.id, owner.id))
  return row ?? null
}

export type SaveProfileResult = { ok: true; handle: string } | { ok: false; error: 'invalid' | 'handleTaken' }

export async function saveProfile(owner: Owner, input: ProfileInput): Promise<SaveProfileResult> {
  const parsed = profileSchema.safeParse(input)
  if (!parsed.success || !ownsPath(owner, parsed.data.avatarPath) || !ownsPath(owner, parsed.data.coverPath)) {
    return { ok: false, error: 'invalid' }
  }
  const data = parsed.data
  const socials = Object.fromEntries(Object.entries(data.socials).filter(([, url]) => url))

  const outcome = await db
    .transaction(async (tx) => {
      const [taken] = await tx
        .select({ id: creators.id })
        .from(creators)
        .where(and(eq(creators.handle, data.handle), ne(creators.id, owner.id)))
      if (taken) return null
      const [current] = await tx
        .select({ avatarPath: creators.avatarPath, coverPath: creators.coverPath })
        .from(creators)
        .where(eq(creators.id, owner.id))
        .for('update')
      await tx
        .update(creators)
        .set({ ...data, bio: data.bio || null, socials })
        .where(eq(creators.id, owner.id))
      return current
    })
    .catch((error: unknown) => {
      // A simultaneous claim of the same handle loses on the unique constraint.
      if (error instanceof Error && 'code' in error && error.code === '23505') return null
      throw error
    })

  if (!outcome) return { ok: false, error: 'handleTaken' }
  if (outcome.avatarPath !== data.avatarPath) await deletePublicObject(outcome.avatarPath)
  if (outcome.coverPath !== data.coverPath) await deletePublicObject(outcome.coverPath)
  return { ok: true, handle: data.handle }
}

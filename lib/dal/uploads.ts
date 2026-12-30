import 'server-only'
import { and, eq, inArray, lt, notExists, sql } from 'drizzle-orm'
import { creators, products, recipes, uploads } from '@/db/schema'
import { db } from '@/lib/db'
import { deleteObject } from '@/lib/storage'
import type { Owner } from './owner'

/**
 * Keeps storage in step with the app (DECISIONS D20). Every upload is recorded here first; a
 * file is deleted as soon as a save or delete drops it, and `sweepUploads` removes the ones that
 * were never saved.
 */

/** How long an unsaved upload is kept: an editor can stay open this long before saving. */
export const UNSAVED_GRACE_MS = 24 * 60 * 60 * 1000

/** Call before the file is stored, so no file in storage is ever untracked. */
export async function recordUpload(owner: Owner, path: string): Promise<void> {
  await db.insert(uploads).values({ path, creatorId: owner.id })
}

/** Every image path this creator's profile, recipes and products use right now. */
const pathsInUse = (owner: Owner) => sql`(
  select ${creators.avatarPath} from ${creators} where ${creators.id} = ${owner.id} and ${creators.avatarPath} is not null
  union all
  select ${creators.coverPath} from ${creators} where ${creators.id} = ${owner.id} and ${creators.coverPath} is not null
  union all
  select ${recipes.photoPath} from ${recipes} where ${recipes.creatorId} = ${owner.id} and ${recipes.photoPath} is not null
  union all
  select ${products.coverPath} from ${products} where ${products.creatorId} = ${owner.id} and ${products.coverPath} is not null
)`

/**
 * Deletes images a save or delete just dropped, unless something else of this creator still uses
 * them. A file whose delete fails stays recorded, so the next sweep retries it.
 */
export async function discardImages(owner: Owner, paths: (string | null | undefined)[]): Promise<void> {
  const candidates = [...new Set(paths)].filter((p): p is string => Boolean(p))
  if (candidates.length === 0) return
  const stillUsed = await db.execute<{ path: string }>(sql`select path from ${pathsInUse(owner)} as used(path)`)
  const used = new Set(stillUsed.map((r) => r.path))
  await remove(candidates.filter((p) => !used.has(p)))
}

/** Removes this creator's uploads that nothing uses and that are past the grace period. */
export async function sweepUploads(owner: Owner, now = new Date()): Promise<number> {
  const unused = await db
    .select({ path: uploads.path })
    .from(uploads)
    .where(
      and(
        eq(uploads.creatorId, owner.id),
        lt(uploads.createdAt, new Date(now.getTime() - UNSAVED_GRACE_MS)),
        sql`${uploads.path} not in ${pathsInUse(owner)}`,
      ),
    )
  await remove(unused.map((u) => u.path))
  return unused.length
}

/**
 * Deletes the files of creators who no longer exist (deleted accounts). Their files are recorded
 * before the account goes (lib/dal/account.ts), so a failed delete is retried on the next run.
 */
export async function purgeDeletedCreatorsFiles(): Promise<void> {
  const rows = await db
    .select({ path: uploads.path })
    .from(uploads)
    .where(notExists(db.select({ id: creators.id }).from(creators).where(eq(creators.id, uploads.creatorId))))
  await remove(rows.map((r) => r.path))
}

async function remove(paths: string[]): Promise<void> {
  const gone: string[] = []
  for (const path of paths) if (await deleteObject(path)) gone.push(path)
  if (gone.length > 0) await db.delete(uploads).where(inArray(uploads.path, gone))
}

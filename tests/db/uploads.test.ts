import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { uploads } from '@/db/schema'
import { db } from '@/lib/db'
import { saveProfile } from '@/lib/dal/profile'
import { deleteRecipe } from '@/lib/dal/recipes'
import { recordUpload, sweepUploads, UNSAVED_GRACE_MS } from '@/lib/dal/uploads'
import { getObject, putObject } from '@/lib/storage'
import { makeCreator, makeRecipe } from '../helpers/factories'

async function upload(owner: { id: string }, kind: string, ageMs = 0) {
  const path = `${owner.id}/${kind}/${crypto.randomUUID()}.webp`
  await recordUpload(owner, path)
  await putObject(path, Buffer.from('img'), 'image/webp')
  if (ageMs)
    await db
      .update(uploads)
      .set({ createdAt: new Date(Date.now() - ageMs) })
      .where(eq(uploads.path, path))
  return path
}

const stored = async (path: string) => (await getObject(path)) !== null
const tracked = async (path: string) => (await db.select().from(uploads).where(eq(uploads.path, path))).length > 0
const profile = (handle: string, avatarPath: string | null) => ({
  handle,
  displayName: 'Test Cook',
  bio: '',
  avatarPath,
  coverPath: null,
  socials: { instagram: '', tiktok: '', youtube: '', website: '' },
  brandColor: '#E4572E',
})

describe('images leave storage when the app stops using them', () => {
  it('the sweep deletes old unsaved uploads, and keeps saved and recent ones', async () => {
    const me = await makeCreator()
    const old = UNSAVED_GRACE_MS + 60_000
    const unsaved = await upload(me, 'recipe', old)
    const saved = await upload(me, 'recipe', old)
    await makeRecipe(me.id, { photoPath: saved })
    const recent = await upload(me, 'recipe')

    expect(await sweepUploads(me)).toBe(1)
    expect(await stored(unsaved)).toBe(false)
    expect(await tracked(unsaved)).toBe(false)
    expect(await stored(saved)).toBe(true)
    expect(await stored(recent)).toBe(true)
  })

  it('replacing a profile photo deletes the old file', async () => {
    const me = await makeCreator()
    const first = await upload(me, 'avatar')
    expect((await saveProfile(me, profile(me.handle, first))).ok).toBe(true)
    const second = await upload(me, 'avatar')
    expect((await saveProfile(me, profile(me.handle, second))).ok).toBe(true)
    expect(await stored(first)).toBe(false)
    expect(await stored(second)).toBe(true)
  })

  it('deleting a recipe deletes its photo, but not one another item still uses', async () => {
    const me = await makeCreator()
    const own = await upload(me, 'recipe')
    const shared = await upload(me, 'recipe')
    const a = await makeRecipe(me.id, { photoPath: own })
    const b = await makeRecipe(me.id, { photoPath: shared })
    await makeRecipe(me.id, { photoPath: shared })
    await deleteRecipe(me, a.id)
    await deleteRecipe(me, b.id)
    expect(await stored(own)).toBe(false)
    expect(await stored(shared)).toBe(true)
  })

  it("never touches another creator's files", async () => {
    const me = await makeCreator()
    const other = await makeCreator()
    const theirs = await upload(other, 'recipe', UNSAVED_GRACE_MS + 60_000)
    await sweepUploads(me)
    expect(await stored(theirs)).toBe(true)
  })
})

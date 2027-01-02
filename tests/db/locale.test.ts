import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { user } from '@/db/schema'
import { db } from '@/lib/db'
import { emailLocaleOf, getLocaleChoice, noteSeenLocale, saveLocaleChoice } from '@/lib/dal/locale'

async function account() {
  const [row] = await db
    .insert(user)
    .values({ email: `l-${crypto.randomUUID().slice(0, 8)}@test.cookdrop.app` })
    .returning({ id: user.id })
  return row!.id
}
const emailLocale = async (id: string) =>
  (
    await db
      .select({ locale: emailLocaleOf(user) })
      .from(user)
      .where(eq(user.id, id))
  )[0]!.locale

describe('account language (D33)', () => {
  it('starts on Automatic, with English for emails', async () => {
    const id = await account()
    expect(await getLocaleChoice(id)).toBeNull()
    expect(await emailLocale(id)).toBe('en')
  })

  it('on Automatic, emails follow the language last seen', async () => {
    const id = await account()
    await noteSeenLocale(id, 'de')
    expect(await getLocaleChoice(id)).toBeNull()
    expect(await emailLocale(id)).toBe('de')
  })

  it('a choice sticks for emails, even when another language is seen later', async () => {
    const id = await account()
    await saveLocaleChoice(id, 'de')
    await noteSeenLocale(id, 'en')
    expect(await getLocaleChoice(id)).toBe('de')
    expect(await emailLocale(id)).toBe('de')
  })

  it('back to Automatic keeps the last language for emails', async () => {
    const id = await account()
    await saveLocaleChoice(id, 'de')
    await saveLocaleChoice(id, null)
    expect(await getLocaleChoice(id)).toBeNull()
    expect(await emailLocale(id)).toBe('de')
  })

  it('the database refuses a language we do not offer', async () => {
    const id = await account()
    await expect(db.update(user).set({ locale: 'fr' }).where(eq(user.id, id))).rejects.toThrow()
    await expect(db.update(user).set({ seenLocale: 'fr' }).where(eq(user.id, id))).rejects.toThrow()
  })
})

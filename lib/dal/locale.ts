import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { user } from '@/db/schema'
import { db } from '@/lib/db'
import type { Locale } from '@/lib/i18n/locale'

/** The account's language (DECISIONS D33): the choice, and the last one seen for emails. */

/** `null` = automatic (the browser decides). A choice is also the email language from now on. */
export async function saveLocaleChoice(userId: string, locale: Locale | null): Promise<void> {
  await db
    .update(user)
    .set(locale ? { locale, seenLocale: locale } : { locale: null })
    .where(eq(user.id, userId))
}

/** Remembers the language a user was just seen using (login, checkout), for later emails. */
export async function noteSeenLocale(userId: string, locale: Locale): Promise<void> {
  await db.update(user).set({ seenLocale: locale }).where(eq(user.id, userId))
}

export async function getLocaleChoice(userId: string): Promise<Locale | null> {
  const [row] = await db.select({ locale: user.locale }).from(user).where(eq(user.id, userId))
  return (row?.locale as Locale | null | undefined) ?? null
}

/** SQL for a user's email language: their choice, else the one last seen. */
export const emailLocaleOf = (table: typeof user) => sql<Locale>`coalesce(${table.locale}, ${table.seenLocale})`

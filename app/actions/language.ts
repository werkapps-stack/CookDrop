'use server'

import { cookies } from 'next/headers'
import { z } from 'zod'
import { saveLocaleChoice } from '@/lib/dal/locale'
import { getViewer } from '@/lib/dal/viewer'
import { LOCALE_COOKIE, localeCookieOptions, LOCALES } from '@/lib/i18n/locale'

const choiceSchema = z.enum([...LOCALES, 'auto'])

/**
 * The language switch (footer and account page; DECISIONS D33). Works signed out (cookie only);
 * signed in it's also saved on the account, so it follows the user to other devices.
 */
export async function setLanguageAction(formData: FormData): Promise<void> {
  const parsed = choiceSchema.safeParse(formData.get('locale'))
  if (!parsed.success) return
  const locale = parsed.data === 'auto' ? null : parsed.data
  await rememberLocale(locale)
  const viewer = await getViewer()
  if (viewer) await saveLocaleChoice(viewer.id, locale)
  // The caller reloads the page: prerendered pages exist once per language, and a refresh would
  // only re-run their dynamic parts.
}

/** Puts a choice in the cookie the proxy reads; `null` removes it (back to the browser's language). */
async function rememberLocale(locale: (typeof LOCALES)[number] | null) {
  const jar = await cookies()
  if (!locale) return void jar.delete(LOCALE_COOKIE)
  jar.set(LOCALE_COOKIE, locale, localeCookieOptions)
}

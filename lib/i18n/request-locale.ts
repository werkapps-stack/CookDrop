import 'server-only'
import { getLocale } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from './locale'

/** The current request's language, narrowed to the supported ones (D33). */
export async function requestLocale(): Promise<Locale> {
  const locale = await getLocale()
  return isLocale(locale) ? locale : DEFAULT_LOCALE
}

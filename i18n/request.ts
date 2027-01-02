import { cookies, headers } from 'next/headers'
import { locale as rootLocale } from 'next/root-params'
import { getRequestConfig } from 'next-intl/server'
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, pickLocale, type Locale } from '@/lib/i18n/locale'

/**
 * The language of this render (DECISIONS D33). Pages and layouts read the `[locale]` segment that
 * proxy.ts chose, so they stay prerendered per language. Server Actions and route handlers can't
 * read it (Next limitation), so they apply the same rule to the request's cookie and header.
 * Code without a request (webhooks, cron) passes the recipient's language explicitly.
 */
export default getRequestConfig(async ({ locale: explicit }) => {
  const locale: Locale = isLocale(explicit) ? explicit : await currentLocale()
  return { locale, messages: (await import(`../messages/${locale}.json`)).default }
})

async function currentLocale(): Promise<Locale> {
  try {
    const segment = await rootLocale()
    if (isLocale(segment)) return segment
  } catch {
    // Server Action or route handler: no root params here.
  }
  try {
    const [jar, head] = await Promise.all([cookies(), headers()])
    return pickLocale(jar.get(LOCALE_COOKIE)?.value, head.get('accept-language'))
  } catch {
    return DEFAULT_LOCALE // no request at all (webhook follow-up, tests)
  }
}

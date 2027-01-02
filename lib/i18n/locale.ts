/**
 * Which language a request gets (DECISIONS D33): the visitor's choice (cookie), then the
 * browser's language, then English. Pure: used by the proxy, Server Actions and route handlers.
 */

export const LOCALES = ['en', 'de'] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

/** Set by the language switch and at login; read only on the server (proxy), so httpOnly. */
export const LOCALE_COOKIE = 'NEXT_LOCALE'
export const localeCookieOptions = {
  maxAge: 60 * 60 * 24 * 365,
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ?? false,
  path: '/',
} as const

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale)

/** "de-AT,de;q=0.9,en;q=0.8" → "de". The first supported language by weight wins. */
export function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null
  const ranked = header
    .split(',')
    .slice(0, 20)
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';')
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
      const weight = q ? Number(q.slice(2)) : 1
      return { base: tag.trim().toLowerCase().split('-')[0], weight: Number.isFinite(weight) ? weight : 0, index }
    })
    .filter((l) => l.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
  return ranked.map((l) => l.base).find(isLocale) ?? null
}

export function pickLocale(cookie: string | null | undefined, acceptLanguage: string | null | undefined): Locale {
  if (isLocale(cookie)) return cookie
  return fromAcceptLanguage(acceptLanguage) ?? DEFAULT_LOCALE
}

import { getSessionCookie } from 'better-auth/cookies'
import { NextResponse, type NextRequest } from 'next/server'
import { LOCALE_COOKIE, LOCALES, pickLocale } from '@/lib/i18n/locale'

/**
 * Language without changing URLs (DECISIONS D33): every page lives under `app/[locale]`, and this
 * rewrites `/library` to `/de/library` (or `/en/…`) from the visitor's choice or browser. Public
 * creator URLs use "@", which can't be a folder name: `/@marie/x` → `/<locale>/c/marie/x`.
 * Paths that already carry a language (Next's own metadata image URLs) pass through.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  // Signed in: the logo and "/" open the studio or the library (app/[locale]/home/route.ts).
  if (pathname === '/' && getSessionCookie(request)) return NextResponse.redirect(new URL('/home', request.url))
  const first = pathname.split('/')[1] ?? ''
  if ((LOCALES as readonly string[]).includes(first)) return NextResponse.next()

  const locale = pickLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get('accept-language'))
  const url = request.nextUrl.clone()
  url.pathname = `/${locale}${pathname.startsWith('/@') ? `/c/${pathname.slice(2)}` : pathname}`
  const response = NextResponse.rewrite(url)
  // The same URL answers in either language.
  response.headers.set('Vary', 'Cookie, Accept-Language')
  return response
}

export const config = {
  // Not API routes, stored images, build files or static files. Handles may contain dots
  // ("@marie.cooks"), so only real file types are skipped.
  matcher: ['/((?!api/|media/|_next/|.*\\.(?:ico|png|svg|jpg|jpeg|webp|txt|xml|json|webmanifest|js|css|map)$).*)'],
}

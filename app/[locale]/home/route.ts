import { NextResponse, type NextRequest } from 'next/server'
import { homePath } from '@/lib/dal/home'
import { getViewer } from '@/lib/dal/viewer'
import { env } from '@/lib/env'

/**
 * `/` for someone with a session cookie (see proxy.ts): the studio or the library. A cookie whose
 * session has ended is cleared, so the visitor sees the home page instead of coming back here.
 */
export async function GET(request: NextRequest) {
  const viewer = await getViewer()
  if (viewer) return NextResponse.redirect(new URL(await homePath(viewer.id), env.NEXT_PUBLIC_APP_URL))
  const response = NextResponse.redirect(new URL('/', env.NEXT_PUBLIC_APP_URL))
  for (const { name } of request.cookies.getAll()) {
    if (name.includes('better-auth.')) {
      response.cookies.set(name, '', { maxAge: 0, path: '/', secure: name.startsWith('__Secure-') })
    }
  }
  return response
}

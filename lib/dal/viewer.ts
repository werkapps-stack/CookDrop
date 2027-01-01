import 'server-only'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { cache } from 'react'
import { auth } from '@/lib/auth'

export type Role = 'buyer' | 'creator' | 'admin'
export type Viewer = { id: string; email: string; role: Role }

/** The signed-in user for this request, or null. Read once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return null
  const { id, email, role } = session.user
  return { id, email, role: role as Role }
})

/** Use in pages and actions that need a signed-in user. */
export async function requireViewer(next: string): Promise<Viewer> {
  const viewer = await getViewer()
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`)
  return viewer
}

/**
 * Admin pages and actions (the role is set only in SQL). Everyone else gets a 404, so `/admin`
 * doesn't reveal itself.
 */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await getViewer()
  if (viewer?.role !== 'admin') notFound()
  return viewer
}

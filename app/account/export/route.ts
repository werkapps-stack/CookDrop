import { APP_DOMAIN } from '@/lib/config'
import { exportUserData } from '@/lib/dal/account'
import { rateLimit } from '@/lib/dal/rate-limit'
import { getViewer } from '@/lib/dal/viewer'

/**
 * "Download my data": everything stored about the signed-in user as one JSON file (GDPR Art. 15
 * and 20; DECISIONS D27). Read-only, so a plain GET link; never cached.
 */
export async function GET() {
  const viewer = await getViewer()
  if (!viewer) return new Response('Sign in first', { status: 401 })
  if (!(await rateLimit(`export:${viewer.id}`, 10, 60 * 60))) return new Response('Too many requests', { status: 429 })

  const data = await exportUserData(viewer.id)
  if (!data) return new Response('Not found', { status: 404 })
  const exportedAt = new Date()
  const filename = `${APP_DOMAIN}-data-${exportedAt.toISOString().slice(0, 10)}.json`
  return new Response(JSON.stringify({ exportedAt, ...data }, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

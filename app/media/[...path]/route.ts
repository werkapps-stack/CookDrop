import { getObject } from '@/lib/storage'

/** Only paths the upload action creates: `<creator id>/<kind>/<uuid>.webp` (no traversal, no other folders). */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const MEDIA_PATH = new RegExp(`^${UUID}/(recipe|product|avatar|cover)/${UUID}\\.webp$`)

/**
 * Streams an image from the private bucket (DECISIONS D17). next/image fetches from here once
 * per size and caches the result; browsers and nginx may cache forever because paths never change.
 */
export async function GET(_request: Request, { params }: RouteContext<'/media/[...path]'>) {
  const path = (await params).path.join('/')
  if (!MEDIA_PATH.test(path)) return new Response('Not found', { status: 404 })
  const object = await getObject(path)
  if (!object) return new Response('Not found', { status: 404 })
  return new Response(object.body, {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ...(object.length !== undefined && { 'Content-Length': String(object.length) }),
      ...(object.etag && { ETag: object.etag }),
    },
  })
}

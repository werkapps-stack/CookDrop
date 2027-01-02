import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { getViewer } from '@/lib/dal/viewer'
import { getCookbookPdf } from '@/lib/pdf/export'

/**
 * Cookbook PDF download (spec: `/api/pdf/<product-id>`; DECISIONS D32). Signed in, and only for
 * someone who can open the cookbook or wrote it; everyone else gets the same 404.
 */
export async function GET(_request: Request, { params }: RouteContext<'/api/pdf/[productId]'>) {
  const { productId } = await params
  const viewer = await getViewer()
  if (!viewer) {
    const next = encodeURIComponent(`/api/pdf/${productId}`)
    return new Response(null, { status: 303, headers: { Location: `/login?next=${next}` } })
  }
  if (!z.uuid().safeParse(productId).success) return notFound()

  const result = await getCookbookPdf(viewer, productId)
  if (!result.ok) {
    return result.error === 'limit'
      ? new Response((await getTranslations('errors'))('pdfLimit'), {
          status: 429,
          headers: { 'Retry-After': '3600', 'Content-Type': 'text/plain; charset=utf-8' },
        })
      : notFound()
  }
  return new Response(result.body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${result.fileName}"`,
      // Holds the buyer's email: never in a shared cache.
      'Cache-Control': 'private, no-store',
    },
  })
}

const notFound = () => new Response('Not found', { status: 404 })

import { getLocale, getTranslations } from 'next-intl/server'
import { formatPrice } from '@/lib/format'
import { OG_SIZE, ogImage, ogResponse } from '@/lib/og'
import { decodeParam, productData } from '../../data'

export const size = OG_SIZE
export const contentType = 'image/png'
export const alt = 'Cookdrop cookbook'

/** The preview card when a cookbook link is shared, e.g. from a story after a reel (D22). */
export default async function Image({ params }: { params: Promise<{ handle: string; product: string }> }) {
  const { handle, product } = await params
  const data = await productData(decodeParam(handle), decodeParam(product))
  if (!data) return new Response('Not found', { status: 404 })
  const t = await getTranslations('product')
  const [cover, avatar] = await Promise.all([
    ogImage(data.product.coverPath ?? data.creator.coverPath, 1200),
    ogImage(data.creator.avatarPath, 280),
  ])
  return ogResponse({
    cover,
    avatar,
    brandColor: data.creator.brandColor,
    title: data.product.title,
    subtitle: `${t('by', { name: data.creator.displayName })} · ${formatPrice(data.product.priceCents, data.product.currency, await getLocale())}`,
  })
}

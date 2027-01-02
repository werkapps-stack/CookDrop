import { storefrontUrl } from '@/lib/links'
import { OG_SIZE, ogImage, ogResponse } from '@/lib/og'
import { decodeParam, storefrontData } from '../data'

export const size = OG_SIZE
export const contentType = 'image/png'
export const alt = 'Cookdrop storefront'

/** The preview card when a storefront link is shared (spec: Open Graph image per creator). */
export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const data = await storefrontData(decodeParam((await params).handle))
  if (!data) return new Response('Not found', { status: 404 })
  const { creator } = data
  const [cover, avatar] = await Promise.all([ogImage(creator.coverPath, 1200), ogImage(creator.avatarPath, 280)])
  return ogResponse({
    cover,
    avatar,
    brandColor: creator.brandColor,
    title: creator.displayName,
    subtitle: storefrontUrl(creator.handle).replace(/^https?:\/\//, ''),
  })
}

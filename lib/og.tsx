import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cacheLife } from 'next/cache'
import { ImageResponse } from 'next/og'
import { APP_DOMAIN } from '@/lib/config'
import { storedImageAsJpeg } from '@/lib/images'

/**
 * Open Graph images for shared storefront and product links (spec; DECISIONS D32): a 1200×630
 * PNG with the cover, the creator's round avatar and the text. Stored images are WebP, which
 * the renderer can't read, so they're converted to JPEG first.
 */

export const OG_SIZE = { width: 1200, height: 630 }

const fontDir = join(process.cwd(), 'assets/fonts')
const readFonts = async () => {
  const [regular, semibold, fraunces] = await Promise.all(
    ['Inter-Regular.ttf', 'Inter-SemiBold.ttf', 'Fraunces-SemiBold.ttf'].map((f) => readFile(join(fontDir, f))),
  )
  return [
    { name: 'Inter', data: regular, weight: 400 as const, style: 'normal' as const },
    { name: 'Inter', data: semibold, weight: 600 as const, style: 'normal' as const },
    { name: 'Fraunces', data: fraunces, weight: 600 as const, style: 'normal' as const },
  ]
}
let fonts: ReturnType<typeof readFonts> | null = null
const loadFonts = () => (fonts ??= readFonts())

/** A stored image as a data URL. Stored paths never change content, so it's cached for good. */
export async function ogImage(path: string | null, width: number): Promise<string | null> {
  'use cache'
  cacheLife('max')
  const jpeg = await storedImageAsJpeg(path, width)
  return jpeg ? `data:image/jpeg;base64,${jpeg.toString('base64')}` : null
}

type Card = {
  cover: string | null
  avatar: string | null
  brandColor: string
  title: string
  subtitle: string
}

export async function ogResponse(card: Card): Promise<ImageResponse> {
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', background: card.brandColor, position: 'relative' }}>
      {card.cover && (
        // eslint-disable-next-line @next/next/no-img-element -- rendered to PNG, not a web page
        <img
          src={card.cover}
          alt=""
          width={OG_SIZE.width}
          height={OG_SIZE.height}
          style={{ position: 'absolute', inset: 0, objectFit: 'cover' }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          background: 'linear-gradient(180deg, rgba(0,0,0,0) 30%, rgba(0,0,0,0.72) 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 64,
          bottom: 56,
          display: 'flex',
          alignItems: 'center',
          gap: 32,
          color: 'white',
        }}
      >
        {card.avatar && (
          // eslint-disable-next-line @next/next/no-img-element -- rendered to PNG, not a web page
          <img
            src={card.avatar}
            alt=""
            width={140}
            height={140}
            style={{ borderRadius: 70, border: '6px solid white', objectFit: 'cover' }}
          />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div style={{ fontFamily: 'Fraunces', fontSize: 68, lineHeight: 1.05, display: 'flex' }}>
            {clip(card.title, 60)}
          </div>
          <div style={{ fontFamily: 'Inter', fontSize: 32, marginTop: 14, opacity: 0.92, display: 'flex' }}>
            {clip(card.subtitle, 80)}
          </div>
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          top: 44,
          right: 56,
          display: 'flex',
          fontFamily: 'Inter',
          fontWeight: 600,
          fontSize: 26,
          color: 'white',
          background: 'rgba(0,0,0,0.35)',
          padding: '8px 18px',
          borderRadius: 999,
        }}
      >
        {APP_DOMAIN}
      </div>
    </div>,
    { ...OG_SIZE, fonts: await loadFonts() },
  )
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)

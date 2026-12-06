import 'server-only'
import sharp from 'sharp'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const MAX_EDGE = 1600
const TARGET_BYTES = 300 * 1024
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp'])

export type ImageError = 'imageTooLarge' | 'imageType'

/**
 * Spec: images only, max 10 MB, re-encoded to WebP under 300 KB, EXIF stripped.
 * The format is read from the file's bytes, never from its name or the browser's MIME type.
 */
export async function toWebp(input: Buffer): Promise<{ ok: true; data: Buffer } | { ok: false; error: ImageError }> {
  if (input.byteLength > MAX_UPLOAD_BYTES) return { ok: false, error: 'imageTooLarge' }

  let format: string | undefined
  try {
    format = (await sharp(input, { limitInputPixels: 50_000_000 }).metadata()).format
  } catch {
    return { ok: false, error: 'imageType' }
  }
  if (!format || !ALLOWED_FORMATS.has(format)) return { ok: false, error: 'imageType' }

  // rotate() applies the EXIF orientation; sharp drops all metadata unless asked to keep it.
  const base = sharp(input, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
  for (const quality of [80, 70, 60, 50]) {
    const data = await base.clone().webp({ quality }).toBuffer()
    if (data.byteLength <= TARGET_BYTES || quality === 50) return { ok: true, data }
  }
  throw new Error('unreachable')
}

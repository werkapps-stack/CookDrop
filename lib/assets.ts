/**
 * URL of a stored image. Images are served by the app at /media (the bucket is private,
 * DECISIONS D17) and optimized by next/image. Safe on client and server.
 */
export function assetUrl(path: string): string
export function assetUrl(path: string | null): string | null
export function assetUrl(path: string | null): string | null {
  return path ? `/media/${path}` : null
}

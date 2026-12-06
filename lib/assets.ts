/** Public URL of a stored image path. Safe on client and server (the base URL is public). */
export function assetUrl(path: string): string
export function assetUrl(path: string | null): string | null
export function assetUrl(path: string | null): string | null {
  return path ? `${process.env.NEXT_PUBLIC_ASSETS_URL}/${path}` : null
}

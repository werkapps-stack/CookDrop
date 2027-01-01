import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * True when the request carries `Authorization: Bearer <secret>` (DECISIONS D29). Compared as
 * hashes in constant time, so neither the content nor the length leaks. No secret, no access.
 */
export function isCronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header?.startsWith('Bearer ')) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(header.slice('Bearer '.length)), digest(secret))
}

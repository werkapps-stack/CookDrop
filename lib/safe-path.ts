/** Accepts only same-site relative paths ("/studio"), never "//evil.com" or "https://…". Prevents open redirects. */
export function safePath(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback
  return value
}

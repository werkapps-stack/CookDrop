import { describe, expect, it } from 'vitest'
import { safePath } from '@/lib/safe-path'

describe('safePath', () => {
  it.each(['/studio', '/library?x=1', '/@marie/cookbook'])('keeps same-site path %s', (p) => {
    expect(safePath(p, '/fallback')).toBe(p)
  })

  it.each(['https://evil.com', '//evil.com', '/\\evil.com', 'studio', '', undefined, 42])('rejects %j', (p) => {
    expect(safePath(p, '/fallback')).toBe('/fallback')
  })
})

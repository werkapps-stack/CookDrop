import { describe, expect, it } from 'vitest'
import { contentPath, reportSchema } from '@/lib/schemas/report'
import { loginSchema } from '@/lib/schemas/auth'
import { claimHandleSchema, handleSchema } from '@/lib/schemas/creator'

describe('handleSchema', () => {
  it.each([
    ['marie.cooks', 'marie.cooks'],
    ['  Marie_Cooks ', 'marie_cooks'],
    ['@demo.kitchen', 'demo.kitchen'],
    ['abc', 'abc'],
    ['a'.repeat(30), 'a'.repeat(30)],
  ])('accepts %j as %j', (input, expected) => {
    expect(handleSchema.parse(input)).toBe(expected)
  })

  it.each([
    ['ab', 'handleInvalid'],
    ['a'.repeat(31), 'handleInvalid'],
    ['marie cooks', 'handleInvalid'],
    ['marie-cooks', 'handleInvalid'],
    ['mårie', 'handleInvalid'],
    ['studio', 'handleReserved'],
    ['ADMIN', 'handleReserved'],
  ])('rejects %j with %s', (input, message) => {
    const result = handleSchema.safeParse(input)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(message)
  })

  it('requires a display name', () => {
    const result = claimHandleSchema.safeParse({ handle: 'marie', displayName: '  ' })
    expect(result.error?.issues[0]?.message).toBe('displayNameRequired')
  })
})

describe('loginSchema', () => {
  it('normalises the email', () => {
    expect(loginSchema.parse({ email: ' Marie@Example.COM ' }).email).toBe('marie@example.com')
  })

  it('rejects an invalid email', () => {
    expect(loginSchema.safeParse({ email: 'not-an-email' }).error?.issues[0]?.message).toBe('emailInvalid')
  })
})

describe('report this content (D27)', () => {
  it.each([
    ['/@marie', '/@marie'],
    ['/@marie/winter-soups', '/@marie/winter-soups'],
    ['/@marie/winter-soups/r/leek-soup', '/@marie/winter-soups/r/leek-soup'],
    ['https://cookdrop.app/@Marie/Winter-Soups/?utm=x#top', '/@marie/winter-soups'],
    ['cookdrop.app/@marie', null], // no scheme: read as a relative path, not ours
    ['/library/123', null],
    ['/@marie/soups/r/x/extra', null],
    ['/@a', null],
    ['javascript:alert(1)', null],
    ['/@marie/../admin', null],
  ])('%s → %s', (input, expected) => {
    expect(contentPath(input)).toBe(expected)
  })

  const valid = {
    path: '/@marie/winter-soups',
    reason: 'copyright',
    details: 'These are my photos from my blog, posted in 2024.',
    name: 'Jo Example',
    email: 'JO@example.com ',
    goodFaith: 'on',
  }
  it('accepts a complete notice and normalises the email', () => {
    expect(reportSchema.parse(valid)).toMatchObject({ path: '/@marie/winter-soups', email: 'jo@example.com' })
  })

  it.each([
    ['path', '/studio', 'reportPath'],
    ['reason', 'spam', 'reportReason'],
    ['details', 'short', 'reportDetails'],
    ['name', 'J', 'reportName'],
    ['email', 'nope', 'emailInvalid'],
    ['goodFaith', undefined, 'reportGoodFaith'],
  ])('rejects a bad %s', (field, value, message) => {
    const result = reportSchema.safeParse({ ...valid, [field]: value })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.message)).toContain(message)
  })
})

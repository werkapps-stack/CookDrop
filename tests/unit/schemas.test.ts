import { describe, expect, it } from 'vitest'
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

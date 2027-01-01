import { describe, expect, it } from 'vitest'
import { isCronAuthorized } from '@/lib/cron'
import { reviewReplySchema, reviewSchema } from '@/lib/schemas/review'

const SECRET = 'a'.repeat(40)
const productId = '4f9b2a52-3c1e-4d7a-9a57-0c3f8e2b1d6e'

describe('isCronAuthorized', () => {
  it('accepts only the exact bearer secret', () => {
    expect(isCronAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true)
    expect(isCronAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false)
    expect(isCronAuthorized(SECRET, SECRET)).toBe(false)
    expect(isCronAuthorized(`bearer ${SECRET}`, SECRET)).toBe(false)
    expect(isCronAuthorized(null, SECRET)).toBe(false)
  })

  it('refuses everything when no secret is set', () => {
    expect(isCronAuthorized('Bearer ', undefined)).toBe(false)
    expect(isCronAuthorized('Bearer undefined', undefined)).toBe(false)
  })
})

describe('reviewSchema', () => {
  it('takes 1–5 stars and an optional comment', () => {
    expect(reviewSchema.parse({ productId, rating: '5', body: '  Lovely  ' })).toEqual({
      productId,
      rating: 5,
      body: 'Lovely',
    })
    expect(reviewSchema.parse({ productId, rating: '1', body: '   ' }).body).toBeNull()
    expect(reviewSchema.parse({ productId, rating: '3' }).body).toBeNull()
  })

  it.each([['0'], ['6'], ['2.5'], ['x'], ['']])('refuses rating %j', (rating) => {
    expect(reviewSchema.safeParse({ productId, rating }).error?.issues[0]?.message).toBe('reviewRating')
  })

  it('refuses comments over 500 characters and bad product ids', () => {
    expect(reviewSchema.safeParse({ productId, rating: '4', body: 'x'.repeat(501) }).error?.issues[0]?.message).toBe(
      'reviewTooLong',
    )
    expect(reviewSchema.safeParse({ productId: 'nope', rating: '4' }).success).toBe(false)
  })

  it('needs a reply with text', () => {
    expect(reviewReplySchema.safeParse({ reviewId: productId, reply: '  ' }).error?.issues[0]?.message).toBe(
      'replyEmpty',
    )
    expect(reviewReplySchema.parse({ reviewId: productId, reply: ' Thanks! ' }).reply).toBe('Thanks!')
  })
})

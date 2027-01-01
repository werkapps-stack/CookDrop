import { z } from 'zod'

/** Reviews (spec: "Reviews"; DECISIONS D29). Error messages are keys under "errors". */

export const REVIEW_MAX = 500

/** Empty text counts as none. */
const optionalText = z
  .string()
  .trim()
  .max(REVIEW_MAX, 'reviewTooLong')
  .transform((v) => v || null)

/** The buyer's form in `/library/<product>`. */
export const reviewSchema = z.object({
  productId: z.uuid('notFound'),
  rating: z.coerce.number<string>('reviewRating').int('reviewRating').min(1, 'reviewRating').max(5, 'reviewRating'),
  body: optionalText.optional().transform((v) => v ?? null),
})

/** The creator's one reply in `/studio/reviews`. */
export const reviewReplySchema = z.object({
  reviewId: z.uuid('notFound'),
  reply: z.string().trim().min(1, 'replyEmpty').max(REVIEW_MAX, 'reviewTooLong'),
})

/** An admin hides a review or shows it again. */
export const reviewVisibilitySchema = z.object({
  reviewId: z.uuid(),
  hidden: z.enum(['true', 'false']).transform((v) => v === 'true'),
})

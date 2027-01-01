import { z } from 'zod'
import { TIME_ZONE } from '@/lib/config'
import { endOfDay } from '@/lib/dates'

/** Discount codes (spec: Feature specs, "Discount codes"; DECISIONS D28). */

const CODE = /^[A-Z0-9_-]{3,20}$/
const FIVE_YEARS_MS = 5 * 365 * 24 * 60 * 60 * 1000

/** Codes are stored and shown in capitals; matching is case-insensitive (citext). */
const codeText = z.string().trim().toUpperCase()

/** `?code=` from a link: anything unreadable is ignored, as if there was no code. */
export const codeParamSchema = codeText.regex(CODE).optional().catch(undefined)

const optionalText = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value)

/** The "New code" form in `/studio/codes`. */
export const discountCodeSchema = z.object({
  code: codeText.regex(CODE, 'codeFormat'),
  percentOff: z.coerce.number<string>('codePercent').int('codePercent').min(1, 'codePercent').max(100, 'codePercent'),
  // "all" or one of the creator's products (checked in the DAL).
  productId: z.union([z.literal('all').transform(() => null), z.uuid('notFound')]),
  maxRedemptions: z.preprocess(
    optionalText,
    z.coerce.number<string>('codeMax').int('codeMax').min(1, 'codeMax').max(100_000, 'codeMax').optional(),
  ),
  // A date input (YYYY-MM-DD): the code works until the end of that day in Berlin.
  expiresOn: z.preprocess(
    optionalText,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'codeExpiry')
      .transform((day) => endOfDay(day, TIME_ZONE))
      .refine((at) => !Number.isNaN(at.getTime()), 'codeExpiry')
      .refine((at) => at.getTime() > Date.now() && at.getTime() < Date.now() + FIVE_YEARS_MS, 'codeExpiry')
      .optional(),
  ),
})
export type DiscountCodeInput = z.infer<typeof discountCodeSchema>

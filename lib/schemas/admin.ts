import { z } from 'zod'
import { parsePrice } from './product'

export const ORDER_STATUSES = [
  'pending',
  'paid',
  'failed',
  'partially_refunded',
  'refunded',
  'disputed',
  'dispute_lost',
] as const

/** `/admin/orders` filters from the URL; anything unreadable is dropped. */
export const orderFiltersSchema = z.object({
  status: z.enum(ORDER_STATUSES).optional().catch(undefined),
  q: z.string().trim().min(1).max(200).optional().catch(undefined),
})
export type OrderFilters = z.infer<typeof orderFiltersSchema>

/** A refund from `/admin/orders/[id]`: the amount as typed ("19", "6,99"), in the order's currency. */
export const refundSchema = z.object({
  orderId: z.uuid(),
  amount: z
    .string()
    .transform((text) => parsePrice(text))
    .refine((cents): cents is number => cents !== null && cents > 0, 'refundAmount'),
  confirm: z.literal('on', 'refundConfirm'),
})

export const creatorStatusSchema = z.object({
  creatorId: z.uuid(),
  status: z.enum(['active', 'suspended']),
})

/** The platform fee as a percentage ("10", "12.5") → basis points, within the DB's 0–50 % check. */
export const creatorFeeSchema = z.object({
  creatorId: z.uuid(),
  feePercent: z
    .string()
    .trim()
    .regex(/^\d{1,2}([.,]\d{1,2})?$/, 'feeInvalid')
    .transform((text) => Math.round(Number(text.replace(',', '.')) * 100))
    .refine((bps) => bps <= 5000, 'feeInvalid'),
})

export const closeReportSchema = z.object({
  reportId: z.uuid(),
  status: z.enum(['resolved', 'dismissed']),
})

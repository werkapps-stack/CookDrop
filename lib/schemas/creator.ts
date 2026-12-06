import { z } from 'zod'
import { RESERVED_HANDLES } from '@/lib/config'

export const HANDLE_PATTERN = /^[a-z0-9._]{3,30}$/

// Messages are keys under "errors" in messages/*.json.
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((h) => h.replace(/^@/, '')) // people paste "@marie.cooks"
  .pipe(
    z
      .string()
      .regex(HANDLE_PATTERN, 'handleInvalid')
      .refine((h) => !RESERVED_HANDLES.has(h), 'handleReserved'),
  )

export const claimHandleSchema = z.object({
  handle: handleSchema,
  displayName: z.string().trim().min(1, 'displayNameRequired').max(60, 'displayNameRequired'),
})
export type ClaimHandleInput = z.input<typeof claimHandleSchema>

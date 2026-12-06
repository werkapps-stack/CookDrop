import { z } from 'zod'

// Messages are keys under "errors" in messages/*.json.
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('emailInvalid').max(254, 'emailInvalid'))

export const loginSchema = z.object({
  email: emailSchema,
  next: z.string().max(512).optional(),
})
export type LoginInput = z.infer<typeof loginSchema>

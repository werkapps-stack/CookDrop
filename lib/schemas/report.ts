import { z } from 'zod'
import { emailSchema } from './auth'

export const REPORT_REASONS = ['copyright', 'illegal', 'other'] as const

/** A storefront, cookbook or preview page: `/@handle`, `/@handle/slug`, `/@handle/slug/r/slug`. */
const CONTENT_PATH = /^\/@[a-z0-9._]{3,30}(\/[a-z0-9-]{1,100}(\/r\/[a-z0-9-]{1,100})?)?$/

/** Reduces a pasted link ("https://cookdrop.app/@marie/soups?x=1") to its path; only our content pages pass. */
export function contentPath(text: string): string | null {
  let path: string
  try {
    path = decodeURIComponent(new URL(text.trim(), 'https://placeholder.invalid').pathname).toLowerCase()
  } catch {
    return null
  }
  path = path.replace(/\/+$/, '')
  return CONTENT_PATH.test(path) ? path : null
}

/** "Report this content" (EU Digital Services Act, Art. 16; DECISIONS D27). */
export const reportSchema = z.object({
  path: z
    .string()
    .max(500, 'reportPath')
    .transform((text) => contentPath(text))
    .refine((path): path is string => path !== null, 'reportPath'),
  reason: z.enum(REPORT_REASONS, 'reportReason'),
  details: z.string().trim().min(10, 'reportDetails').max(2000, 'reportDetails'),
  name: z.string().trim().min(2, 'reportName').max(100, 'reportName'),
  email: emailSchema,
  goodFaith: z.literal('on', 'reportGoodFaith'),
})
export type ReportInput = z.infer<typeof reportSchema>

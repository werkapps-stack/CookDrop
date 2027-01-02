'use server'

import { getTranslations } from 'next-intl/server'
import type { ActionResult } from '@/lib/action-result'
import { APP_NAME } from '@/lib/config'
import { clientIp, rateLimit } from '@/lib/dal/rate-limit'
import { createReport } from '@/lib/dal/reports'
import { sendEmail } from '@/lib/email'
import { noticeEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'
import { reportSchema } from '@/lib/schemas/report'
import { requestLocale } from '@/lib/i18n/request-locale'

/**
 * "Report this content" (DECISIONS D27). Stores the notice for the admin queue and confirms receipt
 * to the sender, as the Digital Services Act asks. Open to everyone, limited per IP.
 */
export async function submitReport(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = reportSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { ok: false, error: 'invalid', details: [...new Set(parsed.error.issues.map((i) => i.message))] }
  }
  if (!(await rateLimit(`report:ip:${await clientIp()}`, 5, 60 * 60))) return { ok: false, error: 'rateLimited' }

  await createReport(parsed.data)
  const locale = await requestLocale()
  const t = await getTranslations({ locale, namespace: 'email.reportReceived' })
  await sendEmail({
    to: parsed.data.email,
    subject: t('subject', { app: APP_NAME }),
    ...noticeEmail({
      lang: locale,
      origin: env.NEXT_PUBLIC_APP_URL,
      t: {
        preview: t('preview'),
        heading: t('heading'),
        body: t('body', { url: new URL(parsed.data.path, env.NEXT_PUBLIC_APP_URL).toString() }),
      },
    }),
  }).catch((error) =>
    // The report is stored; the receipt is a courtesy. The message holds only the SMTP code.
    console.warn('[report] receipt email failed', error instanceof Error ? error.message : 'unknown'),
  )
  return { ok: true }
}

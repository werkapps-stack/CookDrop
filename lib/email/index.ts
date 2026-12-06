import 'server-only'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import type { ReactElement } from 'react'
import { render } from '@react-email/render'
import { Resend } from 'resend'
import { env } from '@/lib/env'

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null
const OUTBOX = path.join(process.cwd(), '.outbox', 'mail.jsonl')

type Email = { to: string; subject: string; react: ReactElement }

/**
 * The only way the app sends email (DECISIONS D5).
 * Without RESEND_API_KEY (dev and E2E builds only, enforced in lib/env.ts) it appends to .outbox/mail.jsonl.
 */
export async function sendEmail({ to, subject, react }: Email): Promise<void> {
  const [html, text] = await Promise.all([render(react), render(react, { plainText: true })])

  if (!resend) {
    await mkdir(path.dirname(OUTBOX), { recursive: true })
    await appendFile(OUTBOX, JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + '\n')
    return
  }

  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text })
  if (error) throw new Error(`Email send failed: ${error.name}`)
}

import 'server-only'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { Resend } from 'resend'
import { env } from '@/lib/env'

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null
const OUTBOX = path.join(process.cwd(), '.outbox', 'mail.jsonl')

/** `html` and `text` come from a template in ./templates. */
type Email = { to: string; subject: string; html: string; text: string }

/**
 * The only way the app sends email (DECISIONS D5).
 * Without RESEND_API_KEY (dev and E2E builds only, enforced in lib/env.ts) it appends to .outbox/mail.jsonl.
 */
export async function sendEmail({ to, subject, html, text }: Email): Promise<void> {
  if (!resend) {
    await mkdir(path.dirname(OUTBOX), { recursive: true })
    await appendFile(OUTBOX, JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + '\n')
    return
  }

  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, html, text })
  if (error) throw new Error(`Email send failed: ${error.name}`)
}

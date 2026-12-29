import 'server-only'
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import nodemailer from 'nodemailer'
import { env } from '@/lib/env'
import { smtpOptions } from './smtp'

const transport = env.MAIL_HOST ? nodemailer.createTransport(smtpOptions({ ...env, MAIL_HOST: env.MAIL_HOST })) : null
const OUTBOX = path.join(process.cwd(), '.outbox', 'mail.jsonl')

/** `html` and `text` come from a template in ./templates. */
type Email = { to: string; subject: string; html: string; text: string }

/**
 * The only way the app sends email (DECISIONS D5, D18): SMTP.
 * Without MAIL_HOST (dev and E2E builds only, enforced in lib/env.ts) it appends to .outbox/mail.jsonl.
 */
export async function sendEmail({ to, subject, html, text }: Email): Promise<void> {
  if (!transport) {
    await mkdir(path.dirname(OUTBOX), { recursive: true })
    await appendFile(OUTBOX, JSON.stringify({ to, subject, text, at: new Date().toISOString() }) + '\n')
    return
  }
  try {
    await transport.sendMail({
      from: { name: env.MAIL_FROM_NAME, address: env.MAIL_FROM_ADDRESS },
      to,
      subject,
      html,
      text,
    })
  } catch (error) {
    // Never log the address or the message: the SMTP error code says enough.
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'unknown'
    throw new Error(`Email send failed: ${code}`)
  }
}

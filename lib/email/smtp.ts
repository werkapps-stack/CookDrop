import type SMTPTransport from 'nodemailer/lib/smtp-transport'

type MailEnv = {
  MAIL_HOST: string
  MAIL_PORT: number
  MAIL_USERNAME?: string
  MAIL_PASSWORD?: string
  MAIL_ENCRYPTION: 'tls' | 'ssl'
}

/** SMTP options from the MAIL_* settings. Always encrypted: STARTTLS is required, never optional. */
export function smtpOptions(env: MailEnv): SMTPTransport.Options {
  return {
    host: env.MAIL_HOST,
    port: env.MAIL_PORT,
    secure: env.MAIL_ENCRYPTION === 'ssl',
    requireTLS: env.MAIL_ENCRYPTION === 'tls',
    auth: env.MAIL_USERNAME ? { user: env.MAIL_USERNAME, pass: env.MAIL_PASSWORD } : undefined,
    // A login email that hangs is worse than one that fails fast and can be resent.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }
}

import { describe, expect, it } from 'vitest'
import { smtpOptions } from '@/lib/email/smtp'

const base = { MAIL_HOST: 'mail.privateemail.com', MAIL_USERNAME: 'hi@cookdrop.app', MAIL_PASSWORD: 'x' }

describe('smtpOptions', () => {
  it('tls on 587 means STARTTLS, required', () => {
    const o = smtpOptions({ ...base, MAIL_PORT: 587, MAIL_ENCRYPTION: 'tls' })
    expect(o).toMatchObject({ host: 'mail.privateemail.com', port: 587, secure: false, requireTLS: true })
    expect(o.auth).toEqual({ user: 'hi@cookdrop.app', pass: 'x' })
  })

  it('ssl on 465 means implicit TLS', () => {
    expect(smtpOptions({ ...base, MAIL_PORT: 465, MAIL_ENCRYPTION: 'ssl' })).toMatchObject({
      port: 465,
      secure: true,
      requireTLS: false,
    })
  })

  it('fails fast instead of hanging', () => {
    expect(smtpOptions({ ...base, MAIL_PORT: 587, MAIL_ENCRYPTION: 'tls' }).connectionTimeout).toBe(10_000)
  })
})

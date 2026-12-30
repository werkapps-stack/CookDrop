import { describe, expect, it } from 'vitest'
import { escapeHtml, html } from '@/lib/email/html'
import { actionEmail, noticeEmail } from '@/lib/email/templates/action'

const copy = { preview: 'Your link', heading: 'Sign in', body: 'Tap below.', button: 'Sign in', ignore: 'Ignore this.' }

describe('email html', () => {
  it('escapes interpolated values but not nested html', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
    expect(html`<p>${'<b>'}${html`<i>ok</i>`}</p>`.value).toBe('<p>&lt;b&gt;<i>ok</i></p>')
  })

  it('magic link: escaped link in html, plain link in text', () => {
    const url = 'https://cookdrop.app/auth/verify?token=abc&next=%2Fstudio'
    const mail = actionEmail({ url, t: { ...copy, heading: 'Hi <script>' } })
    expect(mail.html).toMatch(/^<!DOCTYPE html><html lang="en">/)
    expect(mail.html).toContain('href="https://cookdrop.app/auth/verify?token=abc&amp;next=%2Fstudio"')
    expect(mail.html).toContain('Hi &lt;script&gt;')
    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('src="https://cookdrop.app/brand/cookdrop-wordmark.png"')
    expect(mail.text).toContain(url)
    expect(mail.text.startsWith('Hi <script>')).toBe(true) // plain text isn't HTML
  })

  it('notice: escaped text, no button', () => {
    const mail = noticeEmail({
      origin: 'https://cookdrop.app',
      t: { preview: 'Gone', heading: 'Deleted <b>', body: 'Bye.' },
    })
    expect(mail.html).toContain('Deleted &lt;b&gt;')
    expect(mail.html).not.toContain('<a ')
    expect(mail.text).toBe('Deleted <b>\n\nBye.\n')
  })
})

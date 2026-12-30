import { readFile } from 'node:fs/promises'
import { test as base, expect, type Page } from '@playwright/test'

/**
 * Each test gets its own client IP (nginx sets X-Real-IP in production),
 * so per-IP rate limits don't leak between tests.
 */
export const randomIp = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 255)).join('.')}`

export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'x-real-ip': randomIp() })
  },
})
export { expect }

export const uniqueEmail = () => `buyer-${crypto.randomUUID().slice(0, 8)}@test.cookdrop.app`
export const uniqueHandle = () => `h${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`

/** Latest link to `path` emailed to `email`, read from the outbox the test server writes. */
export async function emailedLink(email: string, path: string): Promise<string> {
  const pattern = new RegExp(`https?://\\S+${path.replaceAll('/', '\\/')}\\?[^\\s\\])]+`)
  for (let attempt = 0; attempt < 50; attempt++) {
    const lines = await readFile('.outbox/mail.jsonl', 'utf8').catch(() => '')
    const url = lines
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { to: string; text: string })
      .filter((m) => m.to === email)
      .map((m) => m.text.match(pattern)?.[0])
      .findLast(Boolean)
    if (url) return url
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`No ${path} link for ${email}`)
}

export const magicLinkFor = (email: string) => emailedLink(email, '/auth/verify')

/**
 * Full magic-link login; returns once signed in. Opens `start` first, or continues on the
 * current login page when `start` is null (e.g. after the app redirected there).
 */
export async function logIn(page: Page, email: string, start: string | null = '/login') {
  if (start) await page.goto(start)
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.goto(await magicLinkFor(email))
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/'))
}

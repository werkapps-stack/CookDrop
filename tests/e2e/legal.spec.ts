import { readFile } from 'node:fs/promises'
import { makeAdmin, seedPurchase } from '../helpers/db'
import { expect, logIn, test, uniqueEmail } from './fixtures'

/** Legal pages, "Report this content" and "Download my data" (M6 part 2, D27). */

test('every legal page is linked from the footer', async ({ page }) => {
  await page.goto('/')
  const legal = page.getByRole('navigation', { name: 'Legal' })
  for (const [link, heading] of [
    ['Imprint', 'Imprint'],
    ['Privacy', 'Privacy policy'],
    ['Terms', 'Terms for buyers'],
    ['Creator terms', 'Terms for creators'],
  ]) {
    await legal.getByRole('link', { name: link, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  }
})

test('a visitor reports a cookbook and an admin closes the report', async ({ page }) => {
  const { handle } = await seedPurchase()
  await page.goto(`/@${handle}/winter-pot`)
  await page.getByRole('link', { name: 'Report this content' }).click()
  await expect(page.getByLabel('Page')).toHaveValue(`/@${handle}/winter-pot`)

  const email = uniqueEmail()
  await page.getByLabel("What's wrong").selectOption('copyright')
  await page.getByLabel('Explain').fill('These are my photos from my own blog, first posted in 2024.')
  await page.getByLabel('Your name').fill('Jo Example')
  await page.getByLabel('Your email').fill(email)
  await page.getByLabel(/in good faith/).check()
  await page.getByRole('button', { name: 'Send report' }).click()
  await expect(page.getByRole('status')).toContainText('received your report')
  const outbox = await readFile('.outbox/mail.jsonl', 'utf8')
  expect(outbox).toContain(`"to":"${email}"`)

  await logIn(page, await makeAdmin(), '/login?next=%2Fadmin%2Freports')
  const report = page.getByRole('listitem').filter({ hasText: `/@${handle}/winter-pot` })
  await expect(report.getByText('Open', { exact: true })).toBeVisible()
  await report.getByRole('button', { name: 'Resolved' }).click()
  await expect(report.getByText('Resolved', { exact: true })).toBeVisible()
})

test('a buyer downloads their data as JSON', async ({ page }) => {
  const { buyerEmail } = await seedPurchase()
  await logIn(page, buyerEmail, '/login?next=%2Faccount')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download my data' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^cookdrop\.app-data-\d{4}-\d{2}-\d{2}\.json$/)
  const data = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(data.account.email).toBe(buyerEmail)
  expect(data.purchases).toEqual([expect.objectContaining({ product: 'Winter Pot', status: 'paid' })])
})

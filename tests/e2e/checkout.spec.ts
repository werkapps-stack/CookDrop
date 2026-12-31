import { seedPurchase } from '../helpers/db'
import { expect, logIn, randomIp, test, uniqueEmail } from './fixtures'

/**
 * After payment (DECISIONS D23). Stripe Checkout itself can't run here: each test starts from what
 * the webhook writes for a paid session (seedPurchase).
 */

test('a new buyer opens their cookbook from the success page, once', async ({ page, browser }) => {
  const sale = await seedPurchase()
  await page.goto(`/checkout/success?session_id=${sale.sessionId}`)
  await expect(page.getByRole('heading', { name: "You're in! Let's cook." })).toBeVisible()
  await page.getByRole('button', { name: 'Open my cookbook' }).click()

  await expect(page).toHaveURL(`/library/${sale.productId}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Winter Pot' })).toBeVisible()
  await page.getByRole('link', { name: /Bought stew/ }).click()
  await expect(page).toHaveURL(`/r/${sale.recipeId}`)
  await expect(page.getByText('paid-for carrots')).toBeVisible()

  // The sign-in can't be used again, e.g. from a shared or leaked success link.
  const other = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': randomIp() } })).newPage()
  await other.goto(`/checkout/success?session_id=${sale.sessionId}`)
  await expect(other.getByRole('button', { name: 'Open my cookbook' })).toHaveCount(0)
  await expect(other.getByText('We emailed you a link to open your cookbook.', { exact: false })).toBeVisible()

  // Once the email's owner logs in by magic link, the success-page session ends (Better Auth
  // revokes sessions of an unproven account), so paying with someone else's email gets no account.
  await logIn(other, sale.buyerEmail)
  await page.reload()
  await expect(page).toHaveURL(/\/login/)
})

test('a buyer who owns the cookbook sees "Open in your library"', async ({ page }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail)
  await page.goto(`/@${sale.handle}/winter-pot`)
  const open = page.getByRole('link', { name: 'Open in your library' })
  await expect(open).toBeVisible()
  await open.click()
  await expect(page).toHaveURL(`/library/${sale.productId}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Winter Pot' })).toBeVisible()
  await page.goto('/library')
  await expect(page.getByRole('link', { name: /Winter Pot/ })).toBeVisible()
})

test('nobody else can open a bought recipe', async ({ page }) => {
  const sale = await seedPurchase()
  await page.goto(`/r/${sale.recipeId}`)
  await expect(page).toHaveURL(/\/login\?next=/)

  await logIn(page, uniqueEmail())
  await page.goto(`/r/${sale.recipeId}`)
  await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible()
  await expect(page.getByText('paid-for carrots')).toHaveCount(0)
  await page.goto(`/library/${sale.productId}`)
  await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible()
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: 'No cookbooks yet' })).toBeVisible()
})

test('buying needs the withdrawal waiver; creators see their own cookbook instead', async ({ page }) => {
  const sale = await seedPurchase()
  await page.goto(`/@${sale.handle}/winter-pot`)
  const waiver = page.getByRole('checkbox', { name: /I want immediate access/ })
  await expect(waiver).toBeVisible()
  await page.getByRole('button', { name: /Get the cookbook/ }).click()
  // The browser stops the form: the box is required.
  await expect(page).toHaveURL(`/@${sale.handle}/winter-pot`)
  expect(await waiver.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true)

  await logIn(page, sale.creatorEmail)
  await page.goto(`/@${sale.handle}/winter-pot`)
  await expect(page.getByText('This is your cookbook.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: /Get the cookbook/ })).toHaveCount(0)
})

test('a subscriber opens the vault and manages the subscription from their account', async ({ page }) => {
  const sale = await seedPurchase({ subscription: true })
  await page.goto(`/checkout/success?session_id=${sale.sessionId}`)
  await page.getByRole('button', { name: 'Open my cookbook' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Soup Club' })).toBeVisible()

  await page.goto('/account')
  const subs = page.getByRole('region', { name: 'Subscriptions' })
  await expect(subs.getByText('Soup Club')).toBeVisible()
  await expect(subs.getByText(/^Paid until /)).toBeVisible()
  // The seeded subscription doesn't exist at Stripe: the portal can't open, and says so.
  await subs.getByRole('button', { name: 'Manage subscription: Soup Club' }).click()
  await expect(subs.getByRole('alert')).toHaveText(/couldn't open your subscription settings/)
})

test('a subscription shows how it renews before joining', async ({ page }) => {
  const sale = await seedPurchase({ subscription: true })
  await page.goto(`/@${sale.handle}/soup-club`)
  await expect(page.getByRole('button', { name: /Join for/ })).toBeEnabled()
  await expect(page.getByText('Renews automatically at', { exact: false })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /I want immediate access/ })).toBeVisible()
})

import { expect, logIn, magicLinkFor, test, uniqueEmail } from './fixtures'

test('a buyer signs in by magic link and signs out', async ({ page }) => {
  const email = uniqueEmail()
  await logIn(page, email)
  await expect(page).toHaveURL('/library')
  await expect(page.getByRole('heading', { name: 'Your library' })).toBeVisible()

  await page.getByRole('link', { name: 'Account' }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/')
  await page.goto('/library')
  await expect(page).toHaveURL('/login?next=%2Flibrary')
})

test('a magic link works once and only once', async ({ page, browser }) => {
  const email = uniqueEmail()
  await logIn(page, email)
  const usedLink = await magicLinkFor(email)

  // Opened again (e.g. on another device): rejected, with a way to get a new link.
  const other = await browser.newPage()
  await other.goto(usedLink)
  await other.getByRole('button', { name: 'Continue' }).click()
  await expect(other.getByRole('alert').filter({ hasText: 'expired or was already used' })).toBeVisible()
  await other.close()
})

test('a magic link opened in another browser signs that browser in', async ({ page, browser }) => {
  const email = uniqueEmail()
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  // Requested in the Instagram browser, opened in Safari: a fresh context with no cookies.
  const other = await (await browser.newContext()).newPage()
  await other.goto(await magicLinkFor(email))
  await other.getByRole('button', { name: 'Continue' }).click()
  await expect(other).toHaveURL('/library')
})

test('an invalid email is rejected before sending', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('not-an-email')
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'valid email' })).toBeVisible()
})

test('login is limited to 5 requests per hour per IP', async ({ page }) => {
  await page.goto('/login')
  for (let i = 0; i < 5; i++) {
    await page.getByLabel('Email').fill(uniqueEmail())
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await page.getByRole('button', { name: 'Use a different email' }).click()
  }
  await page.getByLabel('Email').fill(uniqueEmail())
  await page.getByRole('button', { name: 'Email me a link' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Too many attempts' })).toBeVisible()
})

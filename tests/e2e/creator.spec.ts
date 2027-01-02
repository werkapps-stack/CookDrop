import { expect, logIn, randomIp, test, uniqueEmail, uniqueHandle } from './fixtures'

test('signing up as a creator claims a unique handle', async ({ page }) => {
  // Logged out: the CTA leads through login and back to onboarding.
  await page.goto('/')
  await page.getByRole('link', { name: 'Start selling' }).click()
  await expect(page).toHaveURL('/login?next=%2Fstudio%2Fonboarding')
  const email = uniqueEmail()
  await logIn(page, email, null)
  await expect(page).toHaveURL('/studio/onboarding')

  const handle = uniqueHandle()
  await page.getByLabel('Your handle').fill(`@${handle.toUpperCase()}`)
  await page.getByLabel('Your name').fill('Marie')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio')
  await expect(page.getByTestId('creator-link')).toHaveText(`cookdrop.app/@${handle}`)

  // Signing in again as a creator lands in the studio.
  await page.getByRole('navigation', { name: 'Studio', exact: true }).getByRole('link', { name: 'Account' }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/')
  await logIn(page, email)
  await expect(page).toHaveURL('/studio')
})

test('a taken handle is rejected', async ({ page, browser }) => {
  const handle = uniqueHandle()
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('First')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio')

  const other = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': randomIp() } })).newPage()
  await logIn(other, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await other.getByLabel('Your handle').fill(handle)
  await other.getByLabel('Your name').fill('Second')
  await other.getByRole('button', { name: 'Claim my link' }).click()
  await expect(other.getByRole('alert').filter({ hasText: 'taken' })).toBeVisible()
  await expect(other).toHaveURL('/studio/onboarding')
})

test('invalid and reserved handles are rejected', async ({ page }) => {
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your name').fill('Marie')

  await page.getByLabel('Your handle').fill('no')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '3–30 characters' })).toBeVisible()

  await page.getByLabel('Your handle').fill('studio')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'reserved' })).toBeVisible()
})

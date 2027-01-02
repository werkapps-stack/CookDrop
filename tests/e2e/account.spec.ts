import { emailedLink, expect, logIn, randomIp, test, uniqueEmail, uniqueHandle } from './fixtures'

test('a creator deletes their account from an emailed link', async ({ page, browser }) => {
  const email = uniqueEmail()
  const handle = uniqueHandle()
  await logIn(page, email, '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('Marie Cooks')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio', { timeout: 20_000 })

  // The account sits in the studio nav, under Profile; the studio nav stays.
  await page.getByRole('navigation', { name: 'Studio', exact: true }).getByRole('link', { name: 'Account' }).click()
  await expect(page).toHaveURL('/studio/account')
  await expect(page.getByText(`your storefront cookdrop.app/@${handle},`)).toBeVisible()
  await page.getByRole('button', { name: 'Email me a confirmation link' }).click()
  await expect(page.getByRole('status')).toContainText('Check your email')

  // The link works on any device, signed in or not.
  const other = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': randomIp() } })).newPage()
  const link = await emailedLink(email, '/account/delete')
  await other.goto(link)
  await other.getByRole('button', { name: 'Delete my account' }).click()
  await expect(other.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible()

  await other.goto(link)
  await other.getByRole('button', { name: 'Delete my account' }).click()
  await expect(other.getByRole('alert').filter({ hasText: 'expired or was already used' })).toBeVisible()

  await page.goto('/studio')
  await expect(page).toHaveURL(/\/login/)
  await page.goto(`/@${handle}`)
  await expect(page.getByRole('heading', { name: "This storefront isn't here" })).toBeVisible()
})

test('a buyer deletes their account', async ({ page }) => {
  const email = uniqueEmail()
  await logIn(page, email)
  await page.getByRole('link', { name: 'Account' }).click()
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible()
  await page.getByRole('button', { name: 'Email me a confirmation link' }).click()
  await expect(page.getByRole('status')).toContainText('Check your email')
  await page.goto(await emailedLink(email, '/account/delete'))
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible()
  await page.goto('/library')
  await expect(page).toHaveURL(/\/login/)
})

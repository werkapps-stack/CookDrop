import { expect, logIn, test, uniqueEmail } from './fixtures'

const ENGLISH_HOME = 'Sell your recipes from your link in bio'
const GERMAN_HOME = 'Verkaufe deine Rezepte über den Link in deiner Bio'

test.describe('a German browser', () => {
  test.use({ locale: 'de-DE' })

  test('gets German pages at the same addresses', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: GERMAN_HOME })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'de')
    await page.goto('/login')
    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('button', { name: 'Link per E-Mail senden' })).toBeVisible()
  })
})

test('an English browser gets English, and the footer switch remembers a choice', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: ENGLISH_HOME })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')

  await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Deutsch' }).click()
  await expect(page.getByRole('heading', { level: 1, name: GERMAN_HOME })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: GERMAN_HOME })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'Deutsch' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { level: 1, name: ENGLISH_HOME })).toBeVisible()
})

test('the language picked on the account page follows the buyer to a new device', async ({ page, browser }) => {
  const email = uniqueEmail()
  await logIn(page, email)
  await page.goto('/account')
  const setting = page.getByRole('region', { name: 'Language' })
  await setting.getByRole('button', { name: 'Deutsch' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Konto' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sprache' }).getByRole('button', { name: 'Deutsch' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Another browser in English, with no cookies: German as soon as the buyer logs in.
  const other = await (await browser.newContext({ locale: 'en-US' })).newPage()
  await logIn(other, email)
  await expect(other.getByRole('heading', { level: 1, name: 'Deine Bibliothek' })).toBeVisible()
  await other.close()

  // Back to Automatic: the browser's language again.
  await page.getByRole('region', { name: 'Sprache' }).getByRole('button', { name: 'Automatisch' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
})

import type { Page } from '@playwright/test'
import { expect, logIn, test, uniqueEmail, uniqueHandle } from './fixtures'

async function becomeCreator(page: Page) {
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(uniqueHandle())
  await page.getByLabel('Your name').fill('Marie')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio', { timeout: 20_000 })
}

const studioNav = (page: Page) => page.getByRole('navigation', { name: 'Studio', exact: true })

test('signed out, the home page offers to log in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible()
})

test('a signed-in creator never sees "Log in": the logo, / and /login open the studio', async ({ page }) => {
  await becomeCreator(page)

  await page.goto('/')
  await expect(page).toHaveURL('/studio')
  await page.goto('/login')
  await expect(page).toHaveURL('/studio')
  await page.goto('/login?next=%2Fstudio%2Frecipes')
  await expect(page).toHaveURL('/studio/recipes')

  // From the buyer side (their library) the logo leads back to the studio, and so does "Studio".
  await page.goto('/library')
  await expect(page.getByRole('link', { name: 'Studio' })).toBeVisible()
  await page.getByRole('banner').getByRole('link').first().click()
  await expect(page).toHaveURL('/studio')
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0)
})

test('the account opens inside the studio, under Profile', async ({ page, isMobile }) => {
  await becomeCreator(page)
  await studioNav(page).getByRole('link', { name: 'Account' }).click()
  await expect(page).toHaveURL('/studio/account')
  await expect(page.getByRole('heading', { level: 1, name: 'Account' })).toBeVisible()
  await expect(studioNav(page)).toBeVisible()
  await expect(studioNav(page).getByRole('link', { name: 'Account' })).toHaveAttribute('aria-current', 'page')

  if (isMobile) {
    // Five tabs on a phone; the rest of the studio is listed on the Account page.
    await page.getByRole('navigation', { name: 'More in your studio' }).getByRole('link', { name: 'Payouts' }).click()
    await expect(page).toHaveURL('/studio/payouts')
  } else {
    const labels = await studioNav(page).getByRole('link').allInnerTexts()
    expect(labels.indexOf('Account')).toBe(labels.indexOf('Profile') + 1)
    await studioNav(page).getByRole('link', { name: 'My library' }).click()
    await expect(page).toHaveURL('/library')
  }

  // The old address still works.
  await page.goto('/account')
  await expect(page).toHaveURL('/studio/account')
})

test('a buyer lands in their library from the logo, with Account in the buyer nav', async ({ page }) => {
  await logIn(page, uniqueEmail())
  await page.goto('/')
  await expect(page).toHaveURL('/library')
  await page.getByRole('navigation', { name: 'Your recipes' }).getByRole('link', { name: 'Account' }).click()
  await expect(page).toHaveURL('/account')
  await expect(page.getByRole('link', { name: 'Studio' })).toHaveCount(0)
  await page.getByRole('banner').getByRole('link').first().click()
  await expect(page).toHaveURL('/library')
})

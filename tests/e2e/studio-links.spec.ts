import type { Page } from '@playwright/test'
import { expect, logIn, test, uniqueEmail, uniqueHandle } from './fixtures'

/** Links from the studio to the creator's public storefront (tapped on phones too). */

async function newCreator(page: Page) {
  await logIn(page, uniqueEmail())
  await page.goto('/studio/onboarding')
  const handle = uniqueHandle()
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('Marie')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio')
  return handle
}

test('"View storefront" on the studio home opens the storefront', async ({ page }) => {
  const handle = await newCreator(page)
  await page.getByRole('link', { name: 'View storefront' }).click()
  await expect(page).toHaveURL(`/@${handle}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Marie' })).toBeVisible()
})

test('the profile preview opens the storefront in a new tab', async ({ page, context }) => {
  const handle = await newCreator(page)
  await page.goto('/studio/profile')
  const [storefront] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open my storefront' }).click(),
  ])
  await expect(storefront).toHaveURL(`/@${handle}`)
  await expect(storefront.getByRole('heading', { level: 1, name: 'Marie' })).toBeVisible()
  await expect(page).toHaveURL('/studio/profile')
})

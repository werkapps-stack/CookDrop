import type { Page } from '@playwright/test'
import { setPayoutStatusFor } from '../helpers/db'
import { expect, logIn, randomIp, test, uniqueEmail, uniqueHandle } from './fixtures'

/** Server work (image processing, handle claim) can take a while when the suite runs in parallel. */
const SLOW = 20_000

async function becomeCreator(page: Page) {
  const handle = uniqueHandle()
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('Marie Cooks')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio', { timeout: SLOW })
  return handle
}

/** Creates and publishes a recipe through the editor; returns to the list. */
async function createRecipe(page: Page, title: string, { photo = false } = {}) {
  await page.goto('/studio/recipes')
  await page.getByRole('button', { name: 'New' }).first().click()
  await expect(page).toHaveURL(/\/studio\/recipes\/[0-9a-f-]{36}$/)

  await page.getByLabel('Title').fill(title)
  if (photo) {
    await page.getByLabel('Photo').setInputFiles('tests/e2e/files/dish.jpg')
    await expect(page.getByRole('button', { name: 'Replace' })).toBeVisible({ timeout: SLOW })
  }
  await page.getByLabel('Paste ingredients').fill('200 g spaghetti\n1 lemon, zested\n2 tbsp olive oil')
  await page.getByRole('button', { name: 'Add to list' }).click()
  await expect(page.getByLabel('Ingredient', { exact: true })).toHaveCount(3)
  await page.getByRole('button', { name: 'Add step' }).click()
  await page.getByLabel('Step 1').fill('Boil the pasta for 10 minutes.')

  await page.getByRole('switch').check()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Back' }).click()
  await expect(page).toHaveURL('/studio/recipes')
  await expect(page.getByRole('link', { name: new RegExp(`${title}.*Published`) })).toBeVisible()
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

test('a creator builds a cookbook and visitors can browse it', async ({ page, browser }) => {
  test.slow()
  const handle = await becomeCreator(page)

  // Recipes: an empty title can't be published.
  await page.goto('/studio/recipes')
  await page.getByRole('button', { name: 'New' }).first().click()
  await expect(page).toHaveURL(/\/studio\/recipes\/[0-9a-f-]{36}$/)
  // click, not check: the editor turns the switch back off on purpose.
  await page.getByRole('switch').click()
  await expect(page.getByRole('alert').filter({ hasText: 'Not ready to publish' })).toBeVisible()
  await expect(page.getByRole('switch')).not.toBeChecked()

  await createRecipe(page, 'Lemon pasta', { photo: true })
  await createRecipe(page, 'Secret stew')

  // Product: add both, make the pasta a free preview, then put it first.
  await page.goto('/studio/products/new')
  await page.waitForLoadState('networkidle') // the link suggestion needs the form hydrated
  await page.getByLabel('Title').fill('Weeknight Dinners')
  await expect(page.getByLabel('Link')).toHaveValue('weeknight-dinners')
  await page.getByLabel('Price').fill('12.50')
  await page.getByRole('button', { name: 'Add: Secret stew' }).click()
  await page.getByRole('button', { name: 'Add: Lemon pasta' }).click()
  const chosen = page.getByRole('list', { name: 'Recipes' }).getByRole('listitem')
  await chosen.filter({ hasText: 'Lemon pasta' }).getByLabel('Free preview').check()
  await chosen.filter({ hasText: 'Lemon pasta' }).getByRole('button', { name: 'Move up' }).click()
  await expect(chosen.first()).toContainText('Lemon pasta')
  await page.getByRole('button', { name: 'Create product' }).click()
  await expect(page).toHaveURL(/\/studio\/products\/[0-9a-f-]{36}$/)

  // Publishing waits for payouts, and says where to set them up.
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Set up payouts before publishing.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Payouts' }).last()).toHaveAttribute('href', '/studio/payouts')
  await expect(page.getByTestId('product-status')).toHaveText('Draft: only you can see it')

  await setPayoutStatusFor(handle, 'ready')
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByTestId('product-status')).toHaveText('Live on your storefront')

  // Logged out, phone and desktop widths.
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 1280, height: 800 },
  ]) {
    const context = await browser.newContext({ viewport, extraHTTPHeaders: { 'x-real-ip': randomIp() } })
    const visitor = await context.newPage()

    await visitor.goto(`/@${handle}`)
    await expect(visitor.getByRole('heading', { level: 1, name: 'Marie Cooks' })).toBeVisible()
    await expectNoHorizontalScroll(visitor)
    await visitor.getByRole('link', { name: /Weeknight Dinners/ }).click()

    await expect(visitor).toHaveURL(`/@${handle}/weeknight-dinners`)
    await expect(visitor.getByRole('heading', { level: 1, name: 'Weeknight Dinners' })).toBeVisible()
    await expect(visitor.getByText('€12.50').first()).toBeVisible()
    await expect(visitor.getByRole('button', { name: /Get the cookbook/ })).toBeDisabled()
    await expectNoHorizontalScroll(visitor)

    // The locked recipe is a card, not a link, and its ingredients never reach the page.
    await expect(visitor.getByRole('link', { name: /Secret stew/ })).toHaveCount(0)
    await expect(visitor.getByText('Secret stew')).toBeVisible()
    await expect(visitor.getByText('spaghetti')).toHaveCount(0)

    // The free preview opens in full, with its photo.
    await visitor.getByRole('link', { name: /Lemon pasta/ }).click()
    await expect(visitor).toHaveURL(`/@${handle}/weeknight-dinners/r/lemon-pasta`)
    await expect(visitor.getByText('spaghetti')).toBeVisible()
    const photo = visitor.locator('main img').first()
    await expect(photo).toBeVisible()
    await expect
      .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: SLOW })
      .toBeGreaterThan(0)
    await expectNoHorizontalScroll(visitor)

    // Guessing the locked recipe's URL doesn't open it.
    await visitor.goto(`/@${handle}/weeknight-dinners/r/secret-stew`)
    await expect(visitor.getByRole('heading', { name: "This cookbook isn't available" })).toBeVisible()
    await expect(visitor.getByText('spaghetti')).toHaveCount(0)

    await context.close()
  }

  // Unpublishing takes it off the storefront at once.
  await page.getByRole('button', { name: 'Unpublish' }).click()
  await expect(page.getByTestId('product-status')).toHaveText('Draft: only you can see it')
  const visitor = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': randomIp() } })).newPage()
  await visitor.goto(`/@${handle}`)
  await expect(visitor.getByText('Nothing for sale yet')).toBeVisible()
  await visitor.goto(`/@${handle}/weeknight-dinners`)
  await expect(visitor.getByRole('heading', { name: "This cookbook isn't available" })).toBeVisible()
})

test('profile edits show on the storefront', async ({ page, browser }) => {
  const handle = await becomeCreator(page)
  await page.goto('/studio/profile')
  await page.getByLabel('Name').fill('Chef Marie')
  await page.getByLabel('Bio').fill('Quick dinners for busy people.')
  await page.getByLabel('Instagram').fill('https://instagram.com/marie')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()

  const visitor = await (await browser.newContext({ extraHTTPHeaders: { 'x-real-ip': randomIp() } })).newPage()
  await visitor.goto(`/@${handle}`)
  await expect(visitor.getByRole('heading', { level: 1, name: 'Chef Marie' })).toBeVisible()
  await expect(visitor.getByText('Quick dinners for busy people.')).toBeVisible()
  await expect(visitor.getByRole('link', { name: 'Instagram' })).toHaveAttribute('href', 'https://instagram.com/marie')
})

test('unknown storefronts show a friendly 404', async ({ page }) => {
  await page.goto('/@nobody.here.xyz')
  await expect(page.getByRole('heading', { name: "This storefront isn't here" })).toBeVisible()
  await page.goto('/@bad%20handle')
  await expect(page.getByRole('heading', { name: "This storefront isn't here" })).toBeVisible()
})

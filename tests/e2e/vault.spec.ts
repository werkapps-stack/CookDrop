import { seedPurchase } from '../helpers/db'
import { expect, logIn, test } from './fixtures'

/** The buyer's vault (M5). Each test starts from a paid cookbook: "Winter Pot" with "Bought stew". */

test('from the bio link to cook mode of a bought recipe in under 2 minutes', async ({ page }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail)

  const started = Date.now()
  await page.goto(`/@${sale.handle}`)
  await page.getByRole('link', { name: /Winter Pot/ }).click()
  await page.getByRole('link', { name: 'Open in your library' }).click()
  // The cookbook page links to the same recipe (as a preview) and can still be on screen while the
  // library loads: wait for the library, then take its link, which opens /r/<id>.
  await expect(page).toHaveURL(/\/library\//)
  await page.locator('a[href^="/r/"]', { hasText: 'Bought stew' }).click()
  await page.getByRole('link', { name: 'Start cooking' }).click()
  await expect(page.getByText('1 of 2')).toBeVisible()
  expect(Date.now() - started).toBeLessThan(120_000)

  // One step per screen, with the step's ingredients; timers run from the step. (Next keeps the
  // recipe page mounted but hidden after navigating, so only visible matches count.)
  await expect(page.getByText('Chop the carrots.').filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'paid-for carrots', visible: true })).toBeVisible()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('2 of 2')).toBeVisible()
  await page.getByRole('button', { name: 'Start timer · 20:00' }).click()
  await expect(page.getByRole('timer')).toHaveText(/^(20:00|19:5\d)$/)
  await page.getByRole('link', { name: 'Done' }).click()
  await expect(page).toHaveURL(`/r/${sale.recipeId}`)
})

test('servings and units scale the ingredients and are remembered', async ({ page }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail, `/r/${sale.recipeId}`)
  await expect(page.getByText('200 g')).toBeVisible()

  await page.getByRole('button', { name: 'More servings' }).click()
  await page.getByRole('button', { name: 'More servings' }).click()
  await expect(page.getByText('4 servings', { exact: true })).toBeVisible()
  await expect(page.getByText('400 g')).toBeVisible()
  await page.getByRole('radio', { name: 'US' }).click()
  await expect(page.getByText('14 oz')).toBeVisible()

  await page.reload()
  await expect(page.getByText('4 servings', { exact: true })).toBeVisible()
  await expect(page.getByText('14 oz')).toBeVisible()
})

test('shopping list: add, check off, clear checked', async ({ page }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail, `/r/${sale.recipeId}`)
  await page.getByRole('button', { name: 'Add to shopping list' }).click()
  await expect(page.getByText('Added to your shopping list.')).toBeVisible()
  await page.getByRole('link', { name: 'Shopping list' }).click()

  await expect(page).toHaveURL('/shopping-list')
  await expect(page.getByRole('heading', { name: 'Fruit and vegetables' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pantry' })).toBeVisible()
  await page.getByRole('checkbox', { name: /red lentils/ }).check()
  await expect(page.getByRole('checkbox', { name: /red lentils/ })).toBeChecked()
  await page.getByRole('button', { name: 'Clear checked' }).click()
  await expect(page.getByRole('checkbox', { name: /red lentils/ })).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('checkbox', { name: /paid-for carrots/ })).not.toBeChecked()
  await expect(page.getByRole('checkbox', { name: /red lentils/ })).toHaveCount(0)
})

test('search by ingredient, favourites and recently cooked', async ({ page }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail, `/r/${sale.recipeId}`)
  await page.getByRole('button', { name: 'Favourite' }).click()
  await expect(page.getByRole('button', { name: 'Favourite' })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('link', { name: 'Search' }).click()
  await page.getByLabel('Search your recipes').fill('lent')
  await expect(page).toHaveURL(/q=lent/)
  await expect(page.getByRole('link', { name: /Bought stew/ })).toBeVisible()
  await page.getByLabel('Search your recipes').fill('zzz')
  await expect(page.getByText('No recipes match.', { exact: false })).toBeVisible()

  await page.getByRole('link', { name: 'Library' }).click()
  await expect(
    page.getByRole('region', { name: 'Recently cooked' }).getByRole('link', { name: /Bought stew/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Favourites' }).getByRole('link', { name: /Bought stew/ }),
  ).toBeVisible()
})

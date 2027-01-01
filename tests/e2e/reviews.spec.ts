import { makeAdmin, seedPurchase } from '../helpers/db'
import { testEnv } from '../helpers/env'
import { expect, logIn, test } from './fixtures'

/**
 * Reviews and the cron route (M7 part 2, D29). The seeded cookbook has one recipe, so opening it
 * is enough to review. The emails themselves are covered by tests/db.
 */

test('a buyer reviews, the creator replies, an admin hides it', async ({ page }) => {
  const purchase = await seedPurchase()
  const productPage = `/@${purchase.handle}/winter-pot`
  const reviews = page.getByTestId('reviews')

  await logIn(page, purchase.buyerEmail)
  await page.goto(`/library/${purchase.productId}`)
  await expect(page.getByText('Open 1 recipe to leave a review (0 of 1 so far).')).toBeVisible()
  await page.goto(`/r/${purchase.recipeId}`)
  await expect(page.getByRole('heading', { name: 'Bought stew' })).toBeVisible()
  await expect(async () => {
    // The open is recorded just after the recipe page is sent.
    await page.goto(`/library/${purchase.productId}`)
    await expect(page.getByTestId('review-form')).toBeVisible({ timeout: 1000 })
  }).toPass()
  // Tap the fourth star, as a buyer would (the radio inside is visually hidden).
  await page.locator('label').filter({ hasText: '4 stars out of 5' }).click()
  await expect(page.getByLabel('4 stars out of 5')).toBeChecked()
  await page.getByLabel('Comment (optional)').fill('Warming and easy.')
  await page.getByRole('button', { name: 'Post review' }).click()
  await expect(page.getByText('Thanks! Your review is saved.')).toBeVisible()

  await page.goto(productPage)
  await expect(reviews.getByText('Warming and easy.')).toBeVisible()
  await expect(reviews.getByText(/Verified buyer/)).toBeVisible()
  await expect(reviews.getByText('(1 review)')).toBeVisible()
  await expect(reviews.getByText(purchase.buyerEmail)).toHaveCount(0)

  await page.context().clearCookies()
  await logIn(page, purchase.creatorEmail, '/login?next=%2Fstudio%2Freviews')
  await expect(page.getByText('Warming and easy.')).toBeVisible()
  await page.getByLabel('Your reply').fill('So glad you liked it!')
  await page.getByRole('button', { name: 'Post reply' }).click()
  await expect(page.getByLabel('Your reply')).toHaveCount(0)
  await page.goto(productPage)
  await expect(reviews.getByText('Reply from Seeded Cook')).toBeVisible()
  await expect(reviews.getByText('So glad you liked it!')).toBeVisible()

  await page.context().clearCookies()
  await logIn(page, await makeAdmin(), '/login?next=%2Fadmin%2Freviews')
  const card = page.getByRole('listitem').filter({ hasText: `@${purchase.handle}` })
  await card.getByRole('button', { name: 'Hide' }).click()
  await expect(card.getByRole('button', { name: 'Show again' })).toBeVisible()
  await page.goto(productPage)
  await expect(page.getByRole('heading', { name: 'Winter Pot' })).toBeVisible()
  await expect(reviews).toHaveCount(0)
})

test('cron jobs need the secret', async ({ request }) => {
  expect((await request.get('/api/cron/new-recipes')).status()).toBe(401)
  const wrong = await request.get('/api/cron/new-recipes', { headers: { authorization: 'Bearer wrong' } })
  expect(wrong.status()).toBe(401)
  const auth = { authorization: `Bearer ${testEnv.CRON_SECRET}` }
  expect((await request.get('/api/cron/nope', { headers: auth })).status()).toBe(404)
  const run = await request.get('/api/cron/payout-reminders', { headers: auth })
  expect(run.status()).toBe(200)
  expect(await run.json()).toMatchObject({ job: 'payout-reminders', sent: expect.any(Number) })
})

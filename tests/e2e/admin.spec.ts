import { makeAdmin, seedPurchase } from '../helpers/db'
import { expect, logIn, test } from './fixtures'

/**
 * The admin panel (M6, D26). Refunds themselves go to Stripe and come back by webhook: covered by
 * tests/db/refunds.test.ts and the manual run in PLAN.md.
 */

test('an admin finds an order and sees the refund form with the policy facts', async ({ page }) => {
  const purchase = await seedPurchase()
  await logIn(page, await makeAdmin(), '/login?next=%2Fadmin')
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText('Kept by the platform').first()).toBeVisible()

  await page.getByRole('link', { name: 'Orders' }).click()
  await page.getByLabel('Search').fill(purchase.buyerEmail)
  await page.getByRole('button', { name: 'Show' }).click()
  await page.getByRole('link', { name: /Winter Pot/ }).click()

  await expect(page.getByRole('heading', { name: 'Winter Pot' })).toBeVisible()
  await expect(page.getByText('Within the refund policy.')).toBeVisible()
  await expect(page.getByLabel('Amount (EUR)')).toHaveValue('19.00')
  await expect(page.getByRole('button', { name: 'Refund' })).toBeVisible()
})

test('buyers and visitors get the not-found page on /admin', async ({ page }) => {
  const purchase = await seedPurchase()
  const notFound = page.getByRole('heading', { name: 'Nothing here' })
  await page.goto('/admin')
  await expect(notFound).toBeVisible()

  await logIn(page, purchase.buyerEmail)
  for (const path of ['/admin', '/admin/orders', '/admin/creators']) {
    await page.goto(path)
    await expect(notFound, path).toBeVisible()
    await expect(page.getByText('Kept by the platform')).toHaveCount(0)
  }
})

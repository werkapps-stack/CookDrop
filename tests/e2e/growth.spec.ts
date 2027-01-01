import { readFile } from 'node:fs/promises'
import { seedCode, seedPurchase } from '../helpers/db'
import { expect, logIn, test } from './fixtures'

/**
 * Discount codes on the product page and the creator's sales dashboard (M7 part 1, D28). Creating
 * a code calls Stripe: covered by tests/db/growth.test.ts and the manual run in PLAN.md.
 */

test('?code= shows the discounted price; a bad code keeps the normal one', async ({ page }) => {
  const { handle } = await seedPurchase()
  await seedCode(handle, 'MARIE20', 20)
  const buy = page.getByRole('button', { name: /Get the cookbook/ })

  await page.goto(`/@${handle}/winter-pot?code=marie20`)
  await expect(page.getByTestId('code-note')).toHaveText('MARIE20: 20% off, was €19')
  await expect(buy).toHaveText('Get the cookbook — €15.20')

  await page.goto(`/@${handle}/winter-pot?code=NOPE`)
  await expect(page.getByTestId('code-note')).toContainText("doesn't work here")
  await expect(buy).toHaveText('Get the cookbook — €19')

  // Typing the code reloads the page with it.
  await page.getByText('Have a discount code?').click()
  await page.getByLabel('Discount code').fill('marie20')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page).toHaveURL(/code=marie20/)
  await expect(buy).toHaveText('Get the cookbook — €15.20')
})

test('a creator sees their sales, downloads the CSV and finds their codes', async ({ page }) => {
  const { handle, creatorEmail } = await seedPurchase()
  await seedCode(handle, 'WINTER10', 10)
  await logIn(page, creatorEmail, '/login?next=%2Fstudio%2Fsales')

  await expect(page.getByRole('heading', { name: 'Sales', level: 1 })).toBeVisible()
  await expect(page.getByTestId('sales-all')).toContainText('1 sale · €19 gross')
  await expect(page.getByTestId('sales-list')).toContainText('Winter Pot')
  await expect(page.getByRole('img', { name: /daily earnings/ })).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download CSV' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^cookdrop-sales-\d{4}-\d{2}-\d{2}\.csv$/)
  const csv = await readFile((await download.path())!, 'utf8')
  expect(csv.split('\r\n')[0]).toBe(
    'Date,Product,Buyer country,Currency,Total,Discount,Code,VAT,Platform fee,Stripe fee,Refunded,Your earnings,Status',
  )
  expect(csv).toContain(',Winter Pot,,EUR,19.00,0.00,,3.03,')

  await page.getByRole('link', { name: 'Discount codes' }).click()
  await expect(page.getByRole('heading', { name: 'Discount codes' })).toBeVisible()
  await expect(page.getByText('WINTER10', { exact: true })).toBeVisible()
  await expect(page.getByText('10% off · All your products')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create code' })).toBeVisible()
})

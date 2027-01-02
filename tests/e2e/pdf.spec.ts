import { seedPurchase } from '../helpers/db'
import { expect, logIn, test } from './fixtures'

/** M8 part 1: the cookbook PDF and the preview images for shared links (DECISIONS D32). */

test('a buyer downloads the cookbook PDF from the library; nobody else can', async ({ page, browser }) => {
  const sale = await seedPurchase()
  await logIn(page, sale.buyerEmail, `/library/${sale.productId}`)

  const download = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('winter-pot.pdf')
  const stream = await file.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-')

  // Another buyer gets the same 404 as a missing cookbook; signed out goes to log in.
  const other = await seedPurchase()
  const stranger = await browser.newPage()
  await logIn(stranger, other.buyerEmail)
  expect((await stranger.request.get(`/api/pdf/${sale.productId}`)).status()).toBe(404)
  const anonymous = await browser.newContext()
  const res = await anonymous.request.get(`/api/pdf/${sale.productId}`, { maxRedirects: 0 })
  expect(res.status()).toBe(303)
  expect(res.headers().location).toContain('/login?next=')
  await anonymous.close()
})

test('storefront and product links share a 1200×630 preview image', async ({ page, request }) => {
  const sale = await seedPurchase()
  for (const path of [`/@${sale.handle}`, `/@${sale.handle}/winter-pot`]) {
    await page.goto(path)
    const og = page.locator('meta[property="og:image"]')
    await expect(og).toHaveCount(1)
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200')
    const image = await request.get(new URL((await og.getAttribute('content'))!).pathname)
    expect(image.status()).toBe(200)
    expect(image.headers()['content-type']).toBe('image/png')
  }
})

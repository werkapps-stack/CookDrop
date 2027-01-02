import { setPayoutStatusFor } from '../helpers/db'
import { expect, logIn, test, uniqueEmail, uniqueHandle } from './fixtures'

test('the studio shows where a creator stands with payouts', async ({ page, isMobile }) => {
  const handle = uniqueHandle()
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('Marie')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio')

  // New creator: a setup card on the home page leads to the payouts page.
  await page.getByRole('link', { name: 'Set up payouts' }).click()
  await expect(page).toHaveURL('/studio/payouts')
  await expect(page.getByTestId('payout-status')).toHaveAttribute('data-status', 'none')
  await expect(page.getByLabel('Where do you live?')).toHaveValue('DE')
  await expect(page.getByRole('option', { name: 'France' })).toHaveCount(1)
  await expect(page.getByRole('option', { name: 'United States' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Set up payouts' })).toBeVisible()

  // Left onboarding halfway: "Finish setup" resumes it.
  await setPayoutStatusFor(handle, 'action_required')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Finish setup' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Finish setup' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible()
  await page.goto('/studio')
  await expect(page.getByRole('link', { name: 'Finish payout setup' })).toBeVisible()

  await setPayoutStatusFor(handle, 'in_review')
  await page.goto('/studio/payouts')
  await expect(page.getByRole('heading', { name: 'Stripe is checking your details' })).toBeVisible()

  await setPayoutStatusFor(handle, 'ready')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Payouts ready' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Stripe dashboard' })).toBeVisible()
  await page.goto('/studio')
  await expect(page.getByTestId('creator-link')).toBeVisible()
  // No setup card any more: only the side nav item (on phones Payouts is listed under Account).
  await expect(page.getByRole('link', { name: /payout/i })).toHaveCount(isMobile ? 0 : 1)
})

test('a friendly message when Stripe is unreachable', async ({ page }) => {
  const handle = uniqueHandle()
  await logIn(page, uniqueEmail(), '/login?next=%2Fstudio%2Fonboarding')
  await page.getByLabel('Your handle').fill(handle)
  await page.getByLabel('Your name').fill('Marie')
  await page.getByRole('button', { name: 'Claim my link' }).click()
  await expect(page).toHaveURL('/studio')
  await page.goto('/studio/payouts?error=stripe')
  await expect(page.getByRole('alert').filter({ hasText: "We couldn't reach Stripe" })).toBeVisible()
  // Unknown error keys are ignored (the route announcer is also an alert, so match our text).
  await page.goto('/studio/payouts?error=%3Cscript%3E')
  await expect(page.getByTestId('payout-status')).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: /Stripe|script|wrong/ })).toHaveCount(0)
})

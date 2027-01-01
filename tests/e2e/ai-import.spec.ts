import { seedPurchase } from '../helpers/db'
import { expect, logIn, test } from './fixtures'

/**
 * AI import (M7 part 3, D30). The test server has no ANTHROPIC_API_KEY, so the panel explains that
 * import is off and the editor works as before. The import itself is covered by tests/db with the
 * API mocked, and by the manual run in PLAN.md.
 */
test('without an API key the import panel says it is not set up', async ({ page }) => {
  const purchase = await seedPurchase()
  await logIn(page, purchase.creatorEmail, `/login?next=${encodeURIComponent(`/studio/recipes/${purchase.recipeId}`)}`)
  const panel = page.getByTestId('import-panel')
  // Folded on a recipe that already has content.
  await expect(panel).not.toHaveAttribute('open')
  await panel.getByText('Fill from a caption').click()
  await expect(panel.getByText("AI import isn't set up yet.", { exact: false })).toBeVisible()
  await expect(page.getByLabel('Title')).toHaveValue('Bought stew')
})

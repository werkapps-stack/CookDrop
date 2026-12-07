import { creators, productRecipes, products, recipes, user } from '@/db/schema'
import type { Viewer } from '@/lib/dal/viewer'
import { db } from '@/lib/db'

const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10)

/** Payouts default to ready so publishing works; pass `payoutStatus` to test the gate. */
export async function makeCreator({
  status = 'active',
  payoutStatus = 'ready',
  stripeAccountId = null,
}: Partial<Pick<typeof creators.$inferInsert, 'status' | 'payoutStatus' | 'stripeAccountId'>> = {}) {
  const email = `c-${uid()}@test.cookdrop.app`
  const [u] = await db.insert(user).values({ email, role: 'creator' }).returning({ id: user.id })
  const handle = `c${uid()}`
  const [c] = await db
    .insert(creators)
    .values({ userId: u!.id, handle, displayName: 'Test Cook', status, payoutStatus, stripeAccountId })
    .returning({ id: creators.id })
  const viewer: Viewer = { id: u!.id, email, role: 'creator' }
  return { id: c!.id, handle, viewer }
}

export async function makeRecipe(creatorId: string, overrides: Partial<typeof recipes.$inferInsert> = {}) {
  const slug = `r-${uid()}`
  const [r] = await db
    .insert(recipes)
    .values({
      creatorId,
      title: `Recipe ${slug}`,
      slug,
      isPublished: true,
      ingredients: [{ group: null, amount: 200, unit: 'g', item: 'secret flour', note: '' }],
      steps: [{ text: 'Secret step.', timer_seconds: null }],
      ...overrides,
    })
    .returning()
  return r!
}

export async function makeProduct(
  creatorId: string,
  items: { recipeId: string; isPreview?: boolean }[],
  overrides: Partial<typeof products.$inferInsert> = {},
) {
  const slug = `p-${uid()}`
  const [p] = await db
    .insert(products)
    .values({
      creatorId,
      type: 'cookbook',
      title: 'Cookbook',
      slug,
      priceCents: 1900,
      status: 'published',
      ...overrides,
    })
    .returning()
  if (items.length) {
    await db.insert(productRecipes).values(
      items.map((i, position) => ({
        productId: p!.id,
        recipeId: i.recipeId,
        isPreview: i.isPreview ?? false,
        position,
      })),
    )
  }
  return p!
}

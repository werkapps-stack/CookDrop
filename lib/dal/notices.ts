import 'server-only'
import { and, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import { creators, entitlements, productRecipes, products, recipes, user } from '@/db/schema'
import { db } from '@/lib/db'
import { emailLocaleOf } from './locale'
import { isOpen } from './library'

/**
 * What the scheduled emails go out for (DECISIONS D29). Each claim marks its rows before anything
 * is sent, so a crash mid-run skips an email rather than sending it twice.
 */

/** Creators 24 h to 14 days after sign-up whose payouts still aren't ready, once each. */
export async function claimPayoutReminders() {
  const claimed = await db
    .update(creators)
    .set({ payoutReminderSentAt: new Date() })
    .where(
      and(
        isNull(creators.payoutReminderSentAt),
        ne(creators.payoutStatus, 'ready'),
        ne(creators.status, 'suspended'),
        lt(creators.createdAt, sql`now() - interval '24 hours'`),
        gt(creators.createdAt, sql`now() - interval '14 days'`),
      ),
    )
    .returning({ userId: creators.userId, name: creators.displayName })
  if (claimed.length === 0) return []
  const emails = await db
    .select({ id: user.id, email: user.email, locale: emailLocaleOf(user) })
    .from(user)
    .where(
      inArray(
        user.id,
        claimed.map((c) => c.userId),
      ),
    )
  const userOf = new Map(emails.map((u) => [u.id, u]))
  return claimed.flatMap((c) => {
    const u = userOf.get(c.userId)
    return u ? [{ email: u.email, locale: u.locale, name: c.name }] : []
  })
}

/**
 * Recipes published in a published vault that subscribers haven't been told about, grouped by
 * vault, with the vault's subscribers (open access). Vaults of suspended creators wait.
 */
export async function claimNewRecipes() {
  const liveVaults = db
    .select({ id: products.id })
    .from(products)
    .innerJoin(creators, eq(creators.id, products.creatorId))
    .where(and(eq(products.type, 'subscription'), eq(products.status, 'published'), ne(creators.status, 'suspended')))
  const claimed = await db
    .update(productRecipes)
    .set({ announcedAt: new Date() })
    .where(
      and(
        isNull(productRecipes.announcedAt),
        inArray(productRecipes.productId, liveVaults),
        inArray(
          productRecipes.recipeId,
          db.select({ id: recipes.id }).from(recipes).where(eq(recipes.isPublished, true)),
        ),
      ),
    )
    .returning({
      productId: productRecipes.productId,
      recipeId: productRecipes.recipeId,
      position: productRecipes.position,
    })
  if (claimed.length === 0) return []

  const productIds = [...new Set(claimed.map((c) => c.productId))]
  const [vaults, titles, subscribers] = await Promise.all([
    db
      .select({ id: products.id, title: products.title, creatorName: creators.displayName })
      .from(products)
      .innerJoin(creators, eq(creators.id, products.creatorId))
      .where(inArray(products.id, productIds)),
    db
      .select({ id: recipes.id, title: recipes.title })
      .from(recipes)
      .where(
        inArray(
          recipes.id,
          claimed.map((c) => c.recipeId),
        ),
      ),
    db
      .select({ productId: entitlements.productId, email: user.email, locale: emailLocaleOf(user) })
      .from(entitlements)
      .innerJoin(user, eq(user.id, entitlements.buyerId))
      .where(and(inArray(entitlements.productId, productIds), isOpen)),
  ])
  const titleOf = new Map(titles.map((r) => [r.id, r.title]))
  return vaults.map((vault) => ({
    ...vault,
    recipes: claimed
      .filter((c) => c.productId === vault.id)
      .sort((a, b) => a.position - b.position)
      .map((c) => titleOf.get(c.recipeId) ?? ''),
    subscribers: subscribers.filter((s) => s.productId === vault.id).map(({ email, locale }) => ({ email, locale })),
  }))
}

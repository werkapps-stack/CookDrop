import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { testEnv } from './env'

/** Applies all migrations to the test database, then empties every table. */
export async function resetDatabase() {
  const sql = postgres(testEnv.DATABASE_MIGRATE_URL, { max: 1, onnotice: () => {} })
  try {
    await migrate(drizzle(sql), { migrationsFolder: 'db/migrations' })
    const tables = await sql<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`
    if (tables.length > 0) {
      await sql.unsafe(`truncate table ${tables.map((t) => `"${t.tablename}"`).join(', ')} restart identity cascade`)
    }
  } finally {
    await sql.end()
  }
}

/**
 * E2E stand-in for Stripe onboarding: sets where a creator stands with payouts. The real
 * hosted flow is checked by hand with a Stripe test account (PLAN.md, M3).
 */
export async function setPayoutStatusFor(
  handle: string,
  status: 'none' | 'action_required' | 'in_review' | 'ready' | 'rejected',
) {
  const sql = postgres(testEnv.DATABASE_URL, { max: 1 })
  try {
    const accountId = status === 'none' ? null : `acct_e2e${handle.replace(/\W/g, '')}`
    await sql`update creators set payout_status = ${status}, stripe_account_id = ${accountId} where handle = ${handle}`
  } finally {
    await sql.end()
  }
}

/**
 * E2E stand-in for a Stripe purchase: what the checkout webhook writes for a paid session (a new,
 * unverified buyer, a paid order, access). The webhook itself is covered by tests/db/checkout.test.ts
 * and the real Checkout by the manual run in PLAN.md (M4).
 */
export async function seedPurchase({ subscription = false } = {}) {
  const sql = postgres(testEnv.DATABASE_URL, { max: 1 })
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 10)
  try {
    const [creatorUser] = await sql`
      insert into "user" (email, email_verified, role) values (${`c-${id}@test.cookdrop.app`}, true, 'creator') returning id`
    const handle = `s${id}`
    const [creator] = await sql`
      insert into creators (user_id, handle, display_name, payout_status, stripe_account_id)
      values (${creatorUser!.id}, ${handle}, 'Seeded Cook', 'ready', ${`acct_e2e${id}`}) returning id`
    const [recipe] = await sql`
      insert into recipes (creator_id, title, slug, is_published, servings, ingredients, steps)
      values (${creator!.id}, 'Bought stew', 'bought-stew', true, 2,
        ${sql.json([
          { group: null, amount: 3, unit: '', item: 'paid-for carrots', note: '' },
          { group: null, amount: 200, unit: 'g', item: 'red lentils', note: '' },
        ])},
        ${sql.json([
          { text: 'Chop the carrots.', timer_seconds: null },
          { text: 'Simmer the lentils for 20 minutes.', timer_seconds: 1200 },
        ])}) returning id`
    // A subscription seeds "Soup Club" (€5 / month) with its first paid invoice instead.
    const [product] = subscription
      ? await sql`
          insert into products (creator_id, type, interval, title, slug, price_cents, status)
          values (${creator!.id}, 'subscription', 'month', 'Soup Club', 'soup-club', 500, 'published') returning id`
      : await sql`
          insert into products (creator_id, type, title, slug, price_cents, status)
          values (${creator!.id}, 'cookbook', 'Winter Pot', 'winter-pot', 1900, 'published') returning id`
    await sql`insert into product_recipes (product_id, recipe_id, position) values (${product!.id}, ${recipe!.id}, 0)`
    const buyerEmail = `buyer-${id}@test.cookdrop.app`
    const [buyer] = await sql`insert into "user" (email, email_verified) values (${buyerEmail}, false) returning id`
    const sessionId = `cs_test_e2e${id}abcdefghij`
    const subscriptionId = subscription ? `sub_e2e${id}` : null
    const [order] = await sql`
      insert into orders (buyer_id, product_id, creator_id, stripe_checkout_session_id, stripe_invoice_id,
        stripe_subscription_id, stripe_charge_id, amount_subtotal, amount_tax, amount_total, currency, status, paid_at)
      values (${buyer!.id}, ${product!.id}, ${creator!.id}, ${sessionId}, ${`in_e2e${id}`}, ${subscriptionId},
        ${`ch_e2e${id}`}, 1900, 303, 1900, 'eur', 'paid', now())
      returning id`
    await sql`
      insert into entitlements (buyer_id, product_id, source_order_id, stripe_subscription_id, current_period_end)
      values (${buyer!.id}, ${product!.id}, ${order!.id}, ${subscriptionId},
        ${subscription ? sql`now() + interval '30 days'` : null})`
    return {
      sessionId,
      buyerEmail,
      creatorEmail: `c-${id}@test.cookdrop.app`,
      handle,
      productId: product!.id as string,
      recipeId: recipe!.id as string,
    }
  } finally {
    await sql.end()
  }
}

/** An admin account (the role is only ever set in SQL, spec). Returns its email. */
export async function makeAdmin(): Promise<string> {
  const sql = postgres(testEnv.DATABASE_URL, { max: 1 })
  const email = `admin-${crypto.randomUUID().slice(0, 8)}@test.cookdrop.app`
  try {
    await sql`insert into "user" (email, email_verified, role) values (${email}, true, 'admin')`
    return email
  } finally {
    await sql.end()
  }
}

/** A creator's discount code, as the studio stores it after Stripe made the coupon (D28). */
export async function seedCode(handle: string, code: string, percentOff: number) {
  const sql = postgres(testEnv.DATABASE_URL, { max: 1 })
  try {
    await sql`
      insert into discount_codes (creator_id, code, percent_off, stripe_coupon_id)
      select id, ${code}, ${percentOff}, ${`coupon_e2e${crypto.randomUUID().slice(0, 8)}`} from creators where handle = ${handle}`
  } finally {
    await sql.end()
  }
}

import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { Ingredient, Nutrition, Step } from '@/lib/schemas/recipe'

/** Case-insensitive text (Postgres citext extension, created in the first migration). */
const citext = customType<{ data: string }>({ dataType: () => 'citext' })

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow()
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const userRole = pgEnum('user_role', ['buyer', 'creator', 'admin'])
export const creatorStatus = pgEnum('creator_status', ['pending', 'active', 'suspended'])
export const productType = pgEnum('product_type', ['cookbook', 'subscription'])
export const productStatus = pgEnum('product_status', ['draft', 'published', 'archived'])
export const billingInterval = pgEnum('billing_interval', ['month', 'year'])
/** Where a creator stands with Stripe payouts (DECISIONS D14). Only `ready` can publish. */
export const payoutStatus = pgEnum('payout_status', ['none', 'action_required', 'in_review', 'ready', 'rejected'])
/** Spec values plus `pending` (SEPA and other delayed methods) and `failed` (DECISIONS D11). */
export const orderStatus = pgEnum('order_status', [
  'pending',
  'paid',
  'failed',
  'partially_refunded',
  'refunded',
  'disputed',
  'dispute_lost',
])
export const reportReason = pgEnum('report_reason', ['copyright', 'illegal', 'other'])
export const reportStatus = pgEnum('report_status', ['open', 'resolved', 'dismissed'])
export const entitlementStatus = pgEnum('entitlement_status', ['active', 'past_due', 'canceled', 'revoked'])

// ── Auth (Better Auth core tables; `user` replaces the spec's `profiles`, DECISIONS D4) ──

export const user = pgTable(
  'user',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull().default(''),
    email: citext().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    role: userRole().notNull().default('buyer'),
    // The language the user picked (null: follow the browser); emails fall back to seenLocale (D33).
    locale: text(),
    seenLocale: text().notNull().default('en'),
    stripeCustomerId: text().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('user_locale_supported', sql`${t.locale} in ('en', 'de')`),
    check('user_seen_locale_supported', sql`${t.seenLocale} in ('en', 'de')`),
  ],
)

export const session = pgTable(
  'session',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
)

export const account = pgTable(
  'account',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
)

export const verification = pgTable(
  'verification',
  {
    id: uuid().primaryKey().defaultRandom(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.identifier)],
)

// ── Creators ──

export const creators = pgTable(
  'creators',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    handle: citext().notNull().unique(),
    displayName: text().notNull(),
    bio: text(),
    avatarPath: text(),
    coverPath: text(),
    socials: jsonb()
      .$type<{ instagram?: string; tiktok?: string; youtube?: string; website?: string }>()
      .notNull()
      .default({}),
    brandColor: text().notNull().default('#E4572E'),
    country: text(),
    stripeAccountId: text().unique(),
    payoutStatus: payoutStatus().notNull().default('none'),
    feeBps: integer().notNull().default(1000),
    // Live once a handle is claimed; admins can suspend (DECISIONS D13).
    status: creatorStatus().notNull().default('active'),
    notifyOnSale: boolean().notNull().default(true),
    linkCopiedAt: timestamp({ withTimezone: true }),
    payoutReminderSentAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    check('creators_handle_format', sql`${t.handle}::text ~ '^[a-z0-9._]{3,30}$'`),
    check('creators_bio_length', sql`char_length(${t.bio}) <= 300`),
    check('creators_fee_bps_range', sql`${t.feeBps} between 0 and 5000`),
  ],
)

// ── Recipes and products ──

const textArray = () =>
  text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`)

export const recipes = pgTable(
  'recipes',
  {
    id: uuid().primaryKey().defaultRandom(),
    creatorId: uuid()
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    slug: text().notNull(),
    description: text(),
    photoPath: text(),
    servings: integer().notNull().default(2),
    prepMinutes: integer(),
    cookMinutes: integer(),
    ingredients: jsonb().$type<Ingredient[]>().notNull().default([]),
    steps: jsonb().$type<Step[]>().notNull().default([]),
    nutrition: jsonb().$type<Nutrition>(),
    tags: textArray(),
    diets: textArray(),
    reelUrl: text(),
    isPublished: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique().on(t.creatorId, t.slug), check('recipes_servings_range', sql`${t.servings} between 1 and 50`)],
)

export const products = pgTable(
  'products',
  {
    id: uuid().primaryKey().defaultRandom(),
    creatorId: uuid()
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    type: productType().notNull(),
    title: text().notNull(),
    slug: text().notNull(),
    description: text(),
    coverPath: text(),
    priceCents: integer().notNull(),
    currency: text().notNull().default('eur'),
    interval: billingInterval(),
    status: productStatus().notNull().default('draft'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.creatorId, t.slug),
    check('products_price_min', sql`${t.priceCents} >= 100`),
    check('products_interval_matches_type', sql`(${t.type} = 'subscription') = (${t.interval} is not null)`),
  ],
)

export const productRecipes = pgTable(
  'product_recipes',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    recipeId: uuid()
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    position: integer().notNull().default(0),
    isPreview: boolean().notNull().default(false),
    // Set once subscribers were told about this recipe ("New recipes added", DECISIONS D29).
    announcedAt: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.productId, t.recipeId] }), index().on(t.recipeId)],
)

// ── Orders and access (M4, DECISIONS D23) ──

/**
 * One row per Checkout Session. Written only by the Stripe webhook. The buyer, product and creator
 * links become null when those are deleted: the order stays for the books (Stripe ids and amounts,
 * no email). All amounts are integer cents in `currency`.
 */
export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    buyerId: uuid().references(() => user.id, { onDelete: 'set null' }),
    productId: uuid().references(() => products.id, { onDelete: 'set null' }),
    creatorId: uuid().references(() => creators.id, { onDelete: 'set null' }),
    // One-off orders are keyed by their Checkout Session; subscription orders by their invoice,
    // one per period (the first one also carries its session, for the success page).
    stripeCheckoutSessionId: text().unique(),
    stripeInvoiceId: text().unique(),
    stripeSubscriptionId: text(),
    stripePaymentIntentId: text(),
    stripeChargeId: text().unique(), // refund and dispute events find their order by charge
    stripeTransferId: text(),
    amountSubtotal: integer().notNull(),
    amountDiscount: integer().notNull().default(0),
    amountTax: integer().notNull().default(0),
    amountTotal: integer().notNull(),
    stripeFeeAmount: integer().notNull().default(0),
    platformFeeAmount: integer().notNull().default(0),
    creatorAmount: integer().notNull().default(0),
    amountRefunded: integer().notNull().default(0),
    // Taken back from the creator after refunds and disputes (D26); their net is the difference.
    creatorAmountReversed: integer().notNull().default(0),
    // The creator's code, when it gave a discount on this payment (D28).
    discountCode: citext(),
    currency: text().notNull(),
    buyerCountry: text(),
    withdrawalWaiverAt: timestamp({ withTimezone: true }),
    // One-time sign-in on the success page. Set at once for buyers who already had an account.
    signinUsedAt: timestamp({ withTimezone: true }),
    status: orderStatus().notNull().default('pending'),
    createdAt: createdAt(),
    paidAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.buyerId), index().on(t.creatorId, t.createdAt)],
)

/** What a buyer can open. One row per buyer and product. */
export const entitlements = pgTable(
  'entitlements',
  {
    id: uuid().primaryKey().defaultRandom(),
    buyerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sourceOrderId: uuid().references(() => orders.id, { onDelete: 'set null' }),
    stripeSubscriptionId: text(), // null for one-off cookbooks
    status: entitlementStatus().notNull().default('active'),
    currentPeriodEnd: timestamp({ withTimezone: true }), // null for one-off cookbooks
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.buyerId, t.productId), index().on(t.productId), index().on(t.stripeSubscriptionId)],
)

/** Stripe events seen by the webhook; one is skipped once `processedAt` is set (DECISIONS D11). */
export const stripeEvents = pgTable('stripe_events', {
  id: text().primaryKey(),
  type: text().notNull(),
  receivedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  processedAt: timestamp({ withTimezone: true }),
  error: text(),
})

// ── Vault (M5) ──

/** The buyer's one shopping list, synced across devices. Aisles are worked out when shown. */
export const shoppingListItems = pgTable(
  'shopping_list_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    buyerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    recipeId: uuid().references(() => recipes.id, { onDelete: 'set null' }),
    item: text().notNull(),
    amount: doublePrecision(), // null: "to taste"
    unit: text().notNull().default(''),
    checked: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.buyerId)],
)

export const favorites = pgTable(
  'favorites',
  {
    buyerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    recipeId: uuid()
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.buyerId, t.recipeId] })],
)

/**
 * One row per buyer and recipe (DECISIONS D25): the first open serves the refund rule (M6),
 * the last gives "Recently cooked", counting rows gives top recipes (M7).
 */
export const recipeOpens = pgTable(
  'recipe_opens',
  {
    buyerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    recipeId: uuid()
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    firstOpenedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastOpenedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.buyerId, t.recipeId] }), index().on(t.recipeId)],
)

// ── Moderation (M6, DECISIONS D27) ──

/**
 * "Report this content" notices (EU Digital Services Act, Art. 16): what, where, who reports it.
 * Not linked to accounts; the page is kept as a path so it survives renames and deletions.
 */
export const contentReports = pgTable(
  'content_reports',
  {
    id: uuid().primaryKey().defaultRandom(),
    path: text().notNull(),
    reason: reportReason().notNull(),
    details: text().notNull(),
    reporterName: text().notNull(),
    reporterEmail: text().notNull(),
    status: reportStatus().notNull().default('open'),
    createdAt: createdAt(),
    closedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.status, t.createdAt)],
)

// ── Growth (M7, DECISIONS D28) ──

/**
 * A creator's discount code. This table is the only gate: checkout applies the Stripe Coupon only
 * after the code is checked here. Stripe still enforces `max_redemptions` and `redeem_by`.
 */
export const discountCodes = pgTable(
  'discount_codes',
  {
    id: uuid().primaryKey().defaultRandom(),
    creatorId: uuid()
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    productId: uuid().references(() => products.id, { onDelete: 'cascade' }), // null = every product
    code: citext().notNull(),
    percentOff: integer().notNull(),
    maxRedemptions: integer(),
    expiresAt: timestamp({ withTimezone: true }),
    stripeCouponId: text().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    // A deactivated code's text can be used again for a new code.
    uniqueIndex('discount_codes_active_code')
      .on(t.creatorId, t.code)
      .where(sql`${t.active}`),
    check('discount_codes_percent_range', sql`${t.percentOff} between 1 and 100`),
    check('discount_codes_max_positive', sql`${t.maxRedemptions} > 0`),
  ],
)

/** Daily product-page views and started checkouts, for the creator's funnel (views → checkouts → sales). */
export const productStats = pgTable(
  'product_stats',
  {
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    day: date().notNull(),
    views: integer().notNull().default(0),
    checkouts: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.day] })],
)

/**
 * One rating per buyer and product (DECISIONS D29). Shown as "Verified buyer"; hidden ones leave the
 * product page and its average. The creator replies once.
 */
export const reviews = pgTable(
  'reviews',
  {
    id: uuid().primaryKey().defaultRandom(),
    buyerId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    productId: uuid()
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    rating: integer().notNull(),
    body: text(),
    isHidden: boolean().notNull().default(false),
    creatorReply: text(),
    repliedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique().on(t.buyerId, t.productId),
    index().on(t.productId, t.createdAt),
    check('reviews_rating_range', sql`${t.rating} between 1 and 5`),
    check('reviews_body_length', sql`char_length(${t.body}) <= 500`),
    check('reviews_reply_length', sql`char_length(${t.creatorReply}) <= 500`),
  ],
)

/** Each AI recipe import (spec; DECISIONS D30): what the creator pasted and what came back. */
/**
 * Cookbook PDFs in storage, one per buyer and product (DECISIONS D32). No foreign keys, like
 * `uploads`: a row outlives its user or product until the sweep has deleted the file.
 */
export const pdfExports = pgTable(
  'pdf_exports',
  {
    userId: uuid().notNull(),
    productId: uuid().notNull(),
    path: text().notNull(),
    version: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.productId] }), index().on(t.productId)],
)

export const aiImports = pgTable(
  'ai_imports',
  {
    id: uuid().primaryKey().defaultRandom(),
    creatorId: uuid()
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    sourceText: text().notNull(),
    sourceUrl: text(),
    result: jsonb(),
    status: text().notNull().default('pending'),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.creatorId, t.createdAt),
    check('ai_imports_status', sql`${t.status} in ('pending', 'done', 'failed')`),
  ],
)

// ── Infrastructure ──

/** Fixed-window counters for lib/rate-limit.ts (DECISIONS D6). */
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(),
  count: integer().notNull().default(0),
})

/**
 * Every stored image, so files that were uploaded but never saved, or whose delete failed, still
 * get removed from storage (lib/dal/uploads.ts, DECISIONS D20). No foreign key: a row must outlive
 * its creator so the file can still be cleaned up.
 */
export const uploads = pgTable(
  'uploads',
  {
    path: text().primaryKey(),
    creatorId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.creatorId, t.createdAt)],
)

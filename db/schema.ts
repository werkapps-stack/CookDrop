import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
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

// ── Auth (Better Auth core tables; `user` replaces the spec's `profiles`, DECISIONS D4) ──

export const user = pgTable('user', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().default(''),
  email: citext().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  role: userRole().notNull().default('buyer'),
  locale: text().notNull().default('en'),
  stripeCustomerId: text().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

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
    stripeProductId: text(),
    stripePriceId: text(),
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
  },
  (t) => [primaryKey({ columns: [t.productId, t.recipeId] }), index().on(t.recipeId)],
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

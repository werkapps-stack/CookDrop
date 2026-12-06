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
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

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
    payoutsReady: boolean().notNull().default(false),
    feeBps: integer().notNull().default(1000),
    status: creatorStatus().notNull().default('pending'),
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

// ── Infrastructure ──

/** Fixed-window counters for lib/rate-limit.ts (DECISIONS D6). */
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  windowStart: timestamp({ withTimezone: true }).notNull().defaultNow(),
  count: integer().notNull().default(0),
})

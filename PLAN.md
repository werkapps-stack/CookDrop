# Plan

Read together with the spec and `DECISIONS.md`. This file has the architecture rules (fixed) and the plan for the current milestone (replaced each milestone).

## Architecture rules

1. **One path to data:** page or Server Action → `lib/dal/*` → `lib/db`. Nothing else imports the DB client.
2. **One place per concern:** Zod schemas in `lib/schemas` (shared by client forms and server); money math in `lib/stripe/split.ts`; recipe math in `lib/recipes`; env in `lib/env.ts`; brand name and URLs in `lib/config.ts`; UI text in `messages/*.json`.
3. **Server by default:** Server Components and Server Actions. Client Components only for interactive leaves (editor, scaler, cook mode, shopping list).
4. **Validate at the edge:** every Server Action and route handler parses its input with Zod, checks `viewer` and then calls the DAL. Price, fee, currency and product always come from the DB.
5. **Pure logic stays pure:** `lib/recipes`, `lib/stripe/split.ts` and the ingredient parser have no DB, network or React imports, so they are unit-testable.
6. **Money comes only from webhooks:** orders and entitlements are written only by `lib/stripe/webhook/*` inside a transaction.

## Folder structure

```
/app
  /(marketing)            landing, pricing, legal
  /c/[handle]             storefront        (public /@handle, rewrite in next.config)
  /c/[handle]/[product]   product page      (public /@handle/slug)
  /(buyer)/library, /r/[recipeId], /shopping-list, /account
  /(creator)/studio/...
  /(admin)/admin
  /login, /auth/verify      (no /api/auth route: auth runs through Server Actions, D12)
  /checkout/success
  /api/stripe/webhook         platform events
  /api/stripe/connect-webhook Accounts v2 thin events
  /api/cron/[job]             Ploi scheduler, CRON_SECRET
  /api/pdf/[productId]
/components/ui              shadcn
/components/recipe          card, scaler, ingredient list, cook mode
/db
  schema.ts                 Drizzle schema (types come from here)
  migrations/               generated + custom SQL, one per milestone
  seed.ts
/lib
  config.ts env.ts auth.ts safe-path.ts action-result.ts (storage.ts in M2)
  db/                       client (server-only)
  dal/                      the ONLY importer of db (besides auth.ts); viewer, rate-limit, creators, …
  schemas/                  Zod
  stripe/                   client, connect, checkout, split.ts, webhook/
  recipes/                  scale, units, parse, shopping-merge
  ai/                       import prompt + schema
  email/                    React Email templates + send()
/messages                   en.json, de.json
/tests/unit /tests/db /tests/e2e (/tests/webhooks from M4), /tests/helpers
scripts/db-setup.sql        roles + database, once per environment
docs/DEPLOY.md              Ploi setup and deploy script
```

## Milestone changes vs spec

| Milestone | Change |
|---|---|
| M1 | Supabase/Vercel replaced by Postgres + Drizzle + Better Auth + Ploi staging. `user` table instead of `profiles` |
| M2 | "RLS tests" become DAL access-matrix tests; images go to S3 via `lib/storage.ts` (sharp → WebP, EXIF stripped); MinIO (or a dev bucket) for local storage |
| M3 | `payouts_ready` flag; second webhook route |
| M4 | Webhook writes in `db.transaction`; idempotency per D11 |
| M6 | Also: test a backup restore on staging |
| M5, M7, M8 | As spec |

---

## Current milestone: M3 (plan written when it starts)

---

## Done

### M2 Recipes and storefront (2026-12-06)

**Goal:** a creator builds recipes and a product in the studio and publishes them; anyone can browse `/@handle` and the product page, open preview recipes and see locked recipes as photo and title only. No Stripe yet: the buy button is visible but not active.

#### Decisions (logged as D13 in DECISIONS.md)

- Local and CI object storage: **SeaweedFS** (S3 API). MinIO is deprecated with an archived upstream.
- Photos: one WebP master per upload (auto-rotated, EXIF stripped, max 1600 px, under 300 KB). The 4:5 and 16:9 crops are applied when displayed (centre crop), not stored twice. File inputs accept JPEG/PNG/WebP, so iOS converts HEIC to JPEG before upload (prebuilt sharp can't decode HEIC).
- Reordering uses accessible move up/down buttons instead of a drag library: works with thumbs, keyboard and screen readers.
- Creators are `active` once they claim a handle ("live in under 30 minutes without our help"); admins can suspend in M6.
- Publishing isn't gated yet; M3 adds the "payouts ready" requirement.
- Recipe access in M2: the owner, or anyone for a preview recipe of a published product. `has_recipe_access()` arrives with entitlements in M4.
- Products allow at most 3 preview recipes.
- Caching: public pages load data through cached components tagged `creator:<id>`. Every studio change calls `updateTag` for that creator.

#### Files

- **DB:** `db/schema.ts` adds `recipes`, `products`, `product_recipes` (+ `products.updated_at`); migration `0001_m2_recipes_products`.
- **Pure logic (`lib/recipes`):** `amount.ts` (parse `1/2`, `1 1/2`, `0,5`, `½`; format), `parse.ts` (ingredient lines and pasted blocks, group headers), `timer.ts` (detect "bake 25 minutes"), `group.ts` (flat ingredients ↔ groups); `lib/slug.ts`, `lib/color.ts` (AA-safe brand colour).
- **Schemas:** `lib/schemas/recipe.ts`, `product.ts`, `profile.ts`, plus `publishProblems()` for recipes.
- **Storage:** `lib/storage.ts` (S3 put/delete/public URL), `lib/images.ts` (sharp pipeline), `scripts/storage-setup.ts` (create bucket, public read).
- **DAL:** `lib/dal/recipes.ts`, `products.ts`, `profile.ts` (owner CRUD, all scoped to the viewer's creator), `public.ts` (storefront, product page, preview recipe: public columns only for locked recipes).
- **Studio** (`app/studio/(app)/…` with bottom nav on mobile, side nav from 1024 px): recipes list (search, status filter), recipe editor (autosave every 3 s, paste-to-parse, timers, publish toggle, live preview: side by side on desktop, tab on mobile), products list and editor (recipes, order, previews, price, publish), profile editor (photos, bio, socials, brand colour, handle).
- **Public:** `app/c/[handle]` storefront, `app/c/[handle]/[product]` product page (sticky buy button, FAQ, locked grid), `app/c/[handle]/[product]/r/[recipe]` preview recipe, friendly 404s.
- **Shared components (`components/recipe`):** recipe card, product card, recipe view (used by the editor preview, the public preview and later the vault).

#### Tests

- **Unit:** amount parsing and formatting, line and block parser, timer detection, grouping, slugs, colour contrast, schemas, publish rules.
- **DB:** access matrix for anonymous, other creator and owner; locked recipes never return ingredients or steps; recipes from another creator can't be added to a product; a draft product is invisible.
- **E2E (iPhone 14 + desktop):** a creator creates, edits, reorders and publishes recipes and a product with a photo; logged out, the storefront and product page render with no horizontal scroll; a preview opens; a locked recipe can't be opened.

#### Acceptance (from spec)

- [x] A creator can create, edit, reorder and publish recipes and a product (E2E, both device profiles)
- [x] `/@handle` and the product page render correctly at 375 px and 1280 px (E2E checks no horizontal scroll)
- [x] A logged-out user cannot fetch a locked recipe's ingredients or steps (DB tests call the DAL directly; E2E checks the page and a guessed URL)

### M1 Foundation (2026-12-06)

**Goal:** a deployed, CI-checked app on `staging.cookdrop.app` where a user can sign in by magic link, sign out and claim a creator handle.

### Steps

- [x] 1. Scaffold: Next.js 16.5, TS strict, Tailwind 4, shadcn (Base UI), Fraunces + Inter, spec design tokens
- [x] 2. Config and env: `lib/config.ts`, `lib/env.ts` (validated at startup in `instrumentation.ts`), `.env.example`
- [x] 3. i18n: next-intl, `messages/en.json`, empty `de.json`
- [x] 4. Database: Drizzle schema + migration `0000_m1_foundation`, `scripts/db-setup.sql` (owner and app roles)
- [x] 5. Auth: Better Auth magic links through Server Actions, `/login`, `/auth/verify`, sign out, `getViewer()`
- [x] 6. Email: `lib/email` (Resend, or `.outbox/` in dev and E2E) + magic-link template
- [x] 7. Creator sign-up: `/studio/onboarding`, `claimHandle()` (DB-enforced uniqueness), `/studio`
- [x] 8. Security headers and `/@handle` rewrite
- [x] 9. Observability: Sentry (email scrubbing), PostHog cookieless
- [x] 10. Tests: 40 unit and DB tests (Vitest), 8 E2E tests × iPhone 14 and Desktop Chrome (Playwright)
- [x] 11. CI: GitHub Actions (lint, types, format, audit, unit, DB, E2E) then Ploi deploy webhook; Dependabot
- [ ] 12. Ploi staging: follow `docs/DEPLOY.md` (needs the user's accounts)

### Acceptance (from spec)

- [x] A user can sign in by magic link and sign out (E2E, both device profiles)
- [x] Signing up as a creator claims a unique handle; invalid or taken handles are rejected (E2E + DB tests)
- [ ] CI passes on every push; the staging deploy works (passes locally; needs the GitHub repo and Ploi)

### Needed from you for step 12

- Ploi account with a Hetzner API token connected
- GitHub repo (name/owner) and Ploi linked to it
- DNS access for `cookdrop.app` (A record for `staging`)
- Resend account with the domain verified, a Sentry org (EU), a PostHog project (EU), a Hetzner Object Storage key pair

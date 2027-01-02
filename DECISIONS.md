# Decisions

Changes to the spec (`Cookdrop.app — Implementation Spec for Claude.md`). Where this file and the spec disagree, this file wins. Newest decisions at the bottom.

## D1. Hosting: everything on one Ploi-managed server (2026-12-06)

- **Server:** Hetzner Cloud, Germany (Nuremberg or Falkenstein), Ubuntu LTS, provisioned by Ploi. **8 GB RAM** (shared vCPU, about €10–15/month), not 4 GB: Postgres, the Node app and `next build` all run on the same machine.
- **Runs on the server:** nginx (TLS via Let's Encrypt, reverse proxy), Node 24 LTS running `next start` as a Ploi daemon, PostgreSQL (latest stable). Not the `standalone` output: the server builds the app and already has `node_modules`, so standalone would only add asset-copying steps to the deploy script.
- **Object storage:** Hetzner Object Storage (S3 API, Germany). Two buckets: `cookdrop-public` (avatars, covers, recipe photos) and `cookdrop-private` (cached PDFs, DB backups). Local disk holds no user data.
- **Environments:** local (any Postgres 17, set up with `scripts/db-setup.sql`; object storage arrives in M2), `cookdrop.app` as the only server environment until go-live (Stripe test mode; see D16). A staging site comes at go-live.
- **Replaces:** Vercel and Supabase. Data stays in Germany. Processors for the privacy policy: Hetzner, Ploi, Stripe, Resend, PostHog, Sentry, Anthropic.

## D2. Data layer: Drizzle ORM + postgres.js

- Schema written in TypeScript (`db/schema.ts`), the single source for both SQL migrations and TS types. No type-generation step.
- SQL that Drizzle can't express (citext, `has_recipe_access()`, the full-text search column, the rate-limit function) goes in custom migrations in the same folder.
- One migration per milestone (squash before merging the milestone).
- Two Postgres roles: `cookdrop_owner` runs migrations; `cookdrop_app` can only read and write rows (no DDL, no superuser). Postgres listens on localhost only.
- Real transactions via `db.transaction()` for webhook writes (order + entitlement + event marked processed, all atomic).

## D3. Access control: one Data Access Layer (DAL) instead of RLS

- The browser never talks to the database, so RLS's main job (protecting a public DB API) doesn't apply. Emulating `auth.uid()` per request on pooled connections adds a transaction to every query and is easy to get subtly wrong.
- **Rule:** only `lib/dal/*` imports `lib/db`. An ESLint `no-restricted-imports` rule enforces it, and every DAL file starts with `import 'server-only'`.
- Every DAL read takes `viewer` (`null` for anonymous) and enforces the spec's RLS table in code.
- Paid recipe content (ingredients, steps, nutrition) is selected in exactly one function, `getRecipeForViewer(viewer, id)`, gated by the SQL function `has_recipe_access(recipe_id, user_id)`. Search uses the same function. Public pages use DAL functions that select public columns only.
- **Tests:** the spec's RLS test matrix (anonymous, buyer, other buyer, creator, other creator, admin) runs against the DAL functions on a real Postgres.

## D4. Auth: Better Auth with the magic-link plugin

- Magic links only, no passwords. Sessions are stored in the DB; cookies are HTTP-only, Secure, SameSite=Lax.
- Better Auth's `user` table replaces `profiles`. Extra fields `role`, `locale`, `stripe_customer_id` are declared `input: false`, so the role can only be set by SQL.
- Links are single-use, expire after 24 h (spec) and are token-based (no PKCE), so a link requested in the Instagram browser still works when opened in Mail, Safari or on another device.
- **Success-page auto sign-in reuses the same mechanism:** atomically claim `orders.signin_used_at`, issue a one-time magic-link token server-side, redirect to its verify URL. Login has one code path.

## D5. One email system

All mail, magic links included, is React Email sent via Resend. No auth-provider templates.

## D6. Rate limits in Postgres

A `rate_limits` table and an atomic upsert function behind one `rateLimit(key, limit, windowSeconds)` helper. No Redis.

## D7. Scheduled jobs

Ploi scheduler calls `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/<job>`. Jobs: payout-setup reminder, weekly subscriber digest.

## D8. CI/CD

GitHub Actions on every push: lint, type check, unit, DB/DAL tests and end-to-end tests (Postgres and MinIO as services). On a green `main`, Actions calls Ploi's deploy webhook for `cookdrop.app` (the job is still named `deploy-staging`, D16).

Ploi deploy script: `npm ci`, `npm run db:migrate`, `npm run build` (uploads Sentry source maps), then restart the daemon. Full setup in `docs/DEPLOY.md`. Dependency updates come from Dependabot (built into GitHub, unlike Renovate).

## D9. Server hardening and backups

- Firewall: 22/80/443 only. SSH keys only. Unattended security upgrades, fail2ban. The app runs as a non-root user.
- Secrets only in Ploi's env editor. They are validated with Zod at boot, and the app refuses to start if any are missing.
- nginx `client_max_body_size 12m`; Next.js Server Actions `bodySizeLimit: '10mb'` (default is 1 MB).
- Security headers (CSP, HSTS, frame options) are set only in `next.config`; nginx does TLS and proxying only.
- **Backups:** Ploi database backups every 6 h to `cookdrop-private`, 14-day retention, plus weekly Hetzner server snapshots. A restore is tested once before go-live (M6).

## D10. Spec simplifications

1. Drop `PLATFORM_FEE_BPS`; the `creators.fee_bps` default (1000) is the only source.
2. Drop `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`; hosted Checkout needs no Stripe.js. CSP allows `checkout.stripe.com` redirects only.
3. Replace `charges_enabled` and `payouts_enabled` with one `creators.payouts_ready` flag. Recipient accounts never take charges; the flag is derived from the `stripe_transfers` capability being active and no requirements being due.
4. No job queue; webhooks are processed inline inside one DB transaction.
5. The product-page funnel (views → checkouts → sales) comes from PostHog, so no new table.
6. Service worker via Serwist (`next-pwa` is unmaintained).
7. Seed written in TypeScript (`db/seed.ts`) so it shares the schema types.

## D11. Spec gap fixes

- `order_status` gains `pending` and `failed` (the webhook table uses both).
- **Webhook idempotency:** skip an event only if its `processed_at` is set. On a processing error, store `error`, return 500 and let Stripe retry.
- **Out-of-order events:** subscription handlers create-or-update by `stripe_subscription_id`, so `invoice.paid` may arrive before `checkout.session.completed`.
- **New columns:** `creators.country`, `creators.notify_on_sale` (default true), `creators.link_copied_at`, `creators.payout_reminder_sent_at`, `orders.buyer_country`, `orders.withdrawal_waiver_at`, `products.updated_at`, `recipes.search` (generated tsvector + GIN index).
- **PDF cache key:** the greatest of `products.updated_at` and the `updated_at` of every included recipe.
- **New table:** `content_reports` (reporter email, product id, reason, status, created_at) for the admin moderation queue.
- **New route:** `/api/stripe/connect-webhook` for Accounts v2 thin events (separate signing secret).
- **Env changes:** added `DATABASE_URL`, `DATABASE_MIGRATE_URL`, `BETTER_AUTH_SECRET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BUCKET`, `S3_PRIVATE_BUCKET`, `NEXT_PUBLIC_ASSETS_URL`, `CRON_SECRET`, `SENTRY_AUTH_TOKEN`. Removed the Supabase variables and the two from D10.

## D12. Build-time findings (M1, 2026-12-06)

- **Runtime:** Node 24 LTS everywhere (`.nvmrc`). Node 23 is end-of-life and Vitest 5 refuses it.
- **Next.js 16.5 with Cache Components** (the scaffold default). Pages that read the session render inside `<Suspense>`; their redirect to login streams in. Access checks live in pages, Server Actions and the DAL, never in layouts (layouts don't re-run on client navigation).
- **CSP without nonces:** nonces force every page to render dynamically, which conflicts with prerendered storefronts. So `script-src` allows `'unsafe-inline'` and otherwise only our own origin plus the listed services. `upgrade-insecure-requests` and HSTS apply only when the app URL is HTTPS (WebKit breaks on them over `http://localhost`).
- **Accent colour contrast:** the spec's tomato `#E4572E` scores 3.68:1 with white text, below AA. Applying the spec's own "darken automatically" rule, buttons use `#C9461F` (4.80:1); `#E4572E` stays as the decorative brand colour. Warning amber `#C77D00` (3.30:1) is for icons and borders, never for text.
- **No public auth API:** Better Auth runs only through `auth.api` in three Server Actions (request link, verify, sign out). There is no `/api/auth/*` route.
- **Magic link opens our page, and signing in needs one tap.** Email security scanners that pre-open links would otherwise use up the single-use token. Tokens are stored hashed. Sessions last 60 days.
- **E2E runs a production build** on the `cookdrop_test` database. `E2E_TEST_MODE=true` is the only way a production build may send mail to `.outbox/` instead of Resend.
- **UI kit:** shadcn's current default (`base-nova`, built on Base UI). Links styled as buttons use `buttonVariants` on a real `<Link>`, so screen readers announce them as links.
- **Supply chain:** npm 11 blocks install scripts unless approved. Approved: esbuild, @swc/core, @parcel/watcher, fsevents. Denied: core-js (banner only). CI fails on high-severity advisories in production dependencies; the remaining moderate advisory sits in `drizzle-kit`'s bundled esbuild dev server, which we never run.

## D13. Recipes and storefront (M2, 2026-12-06)

- **Object storage:** S3 API everywhere. Hetzner Object Storage in production, SeaweedFS (`weed mini`) locally and in CI. MinIO is deprecated with an archived upstream.
- **Photos:** one WebP master per upload (auto-rotated, EXIF stripped, max 1600 px, under 300 KB). 4:5, 16:9 and square crops happen at display time. Inputs accept JPEG/PNG/WebP only, so iOS converts HEIC before upload (prebuilt sharp can't decode HEIC). Uploads are rate-limited (60/hour) and paths are `<creator id>/<kind>/<uuid>.webp`. The DAL refuses any image path outside the creator's own folder. A replaced photo is deleted. Placeholders are a flat colour until M8 adds blur.
- **Reordering:** accessible move up/down buttons instead of a drag library. They work with thumbs, keyboard and screen readers.
- **Creators are `active` once they claim a handle** ("live in under 30 minutes"). Admins can suspend them in M6. Publishing isn't gated until M3 adds "payouts ready".
- **Public access in M2:** anonymous visitors see published products of active creators. Locked recipes expose card fields only (title, photo, times, diets). The full recipe is served only for a published preview recipe of a live product. DB tests check this directly. `has_recipe_access()` arrives with entitlements in M4.
- **Max 3 preview recipes per product.** Products need at least one published recipe to go live. Only drafts can be deleted; anything that was live is archived instead.
- **Caching:** public pages load through `'use cache'` functions (`app/c/data.ts`) tagged `handle:<handle>` and `creator:<id>`. Studio actions call `updateTag`, so edits and unpublishing show at once. URL params are validated before reaching the database.
- **Brand colour** is darkened automatically to reach AA contrast with white text and applied as `--primary` on the creator's pages.
- **Deferred:** bulk recipe actions (not needed at launch).

## D14. Stripe Connect onboarding (M3, 2026-12-07)

- **SDK and API:** `stripe` 23.2.0 with its pinned API version `2026-11-18.endive`. Calls were checked against the SDK types and Stripe's docs.
- **Spec changes forced by the current API:** account links no longer take `use_case.account_onboarding.configurations` (removed in 2026). Stripe collects what the requested `stripe_transfers` capability needs. The Express Dashboard opens through a v2 account link with `use_case.type = 'account_dashboard'` (Stripe's v2 docs), not the v1 login link.
- **`creators.payout_status`** (`none | action_required | in_review | ready | rejected`) replaces D10's `payouts_ready` flag. It's derived in one pure function: `ready` when `stripe_transfers` is `active`, `rejected` when rejected or unsupported, `action_required` when a requirement awaits the creator and is currently or past due, otherwise `in_review`. Pages read the column and never wait on Stripe.
- **Sync points:** return from onboarding, the "Check again" button, and Accounts v2 thin events at `/api/stripe/connect-webhook`. Each one re-reads the account, so duplicate and out-of-order events are harmless, and this endpoint needs no event log (the M4 payments webhook keeps one, D11).
- **No duplicate accounts:** account creation uses the idempotency key `account_<creator id>`, and the DB keeps the first account id it saves.
- **Countries:** EU/EEA and UK (`PAYOUT_COUNTRIES`), asked before the account is created.
- **Publishing needs `ready`.** If payouts stop being ready later, live products stay visible and M4 checkout refuses to sell.
- **Test mode is enforced in code:** `lib/env.ts` rejects any Stripe key that isn't a test key. Going live means changing that line on purpose.
- **CSP:** `form-action` allows `https://connect.stripe.com`, so the redirect to Stripe also works before JavaScript loads.
- **Testing:** unit tests cover the status function, DB tests cover gating and storage, and a route test signs real thin-event payloads with Stripe calls mocked. E2E seeds payout states in the database. The hosted onboarding itself is a manual check with a Stripe test account.
- **Deferred to M7:** the "payouts not set up" reminder email, which goes out with the other creator emails.

## D15. Deploy findings (2026-12-21)

- **Migrations run through `scripts/migrate.mts`** (Drizzle's own migrator, same tracking table) instead of `drizzle-kit migrate`, which hid connection and SQL errors behind a spinner that never ended. The script gives up after 10 s, prints the database error and exits non-zero, so a broken deploy stops right there.
- **`npm run env:check` runs first in the deploy script.** It checks the server's `.env` against the production rules in `lib/env.ts` and names each missing or invalid variable. Without it, the failure surfaced mid-build as "Failed to collect page data".
- **Database passwords go into URLs.** Generate them with `openssl rand -hex 24` (URL-safe), or percent-encode `/ + @ # ? :`. An unencoded `/` makes the URL unparseable.

## D16. One environment until go-live (2026-12-22)

- **Emails without React Email:** its packages are deprecated and pulled in five high-severity advisories (`html-to-text` → `domutils`). Templates are now plain functions using an escaping `html` tag (`lib/email/html.ts`) and return `{ html, text }`, with the plain text written by hand. No new dependencies.

- `cookdrop.app` on Ploi is the test environment until launch: Stripe test mode, database `cookdrop_staging`, its own Resend domain, bucket and Stripe event destination. There's no separate staging site for now.
- At go-live (checklist in the spec), the same site switches to live keys and a fresh database. A staging site can be added later if needed. The CI job keeps the name `deploy-staging`; it deploys this site.

## D17. Storage: a folder in the shared private AWS bucket (2026-12-29)

- Supersedes the Hetzner Object Storage plan (D1, D13). Cookdrop files live under `cookdrop/` (`STORAGE_PREFIX`) in the existing AWS S3 bucket in `eu-central-1` that Mietklar also uses. The env names match Mietklar's (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, `AWS_USE_PATH_STYLE_ENDPOINT`, plus `AWS_ENDPOINT` for SeaweedFS locally and in CI).
- **The bucket stays private.** A public-read policy would expose Mietklar's data, and Block Public Access would have to be loosened. So images are served by the app at `/media/<creator>/<kind>/<uuid>.webp`, a route that only accepts that exact shape (no traversal, no other folders). It streams from S3 with `immutable` caching. next/image optimizes from it (`images.localPatterns`, no query strings) and caches each size on disk, so S3 is read about once per image. The CSP `img-src` is back to `'self'`. Database paths never include the prefix.
- **Least privilege:** a Cookdrop-only IAM user allowed only `Get/Put/DeleteObject` on `BUCKET/cookdrop/*` (policy in `docs/DEPLOY.md`). Cookdrop never lists the bucket or changes its settings.
- `scripts/storage-dev.mts` (formerly `storage-setup`) only creates the bucket on local SeaweedFS and in CI. It refuses to run without `AWS_ENDPOINT`.
- Private files later (cookbook PDFs in M5) go in the same folder behind access checks in their own route, with no second bucket.

## D18. Email over SMTP instead of Resend (2026-12-29)

- Login emails go out over SMTP through the existing `hi@cookdrop.app` mailbox (Namecheap Private Email, `mail.privateemail.com:587`, STARTTLS required). It uses Laravel-style `MAIL_*` names, as on Mietklar. This replaces Resend (D5 stays: still one email system, `lib/email`). The `resend` dependency is gone, and `nodemailer` sends.
- STARTTLS is required (`requireTLS`), never opportunistic. Timeouts are short, so a stuck SMTP server fails the send quickly. Errors are logged by SMTP code only, never with the address or content.
- Trade-off: a mailbox provider has hourly sending limits and no delivery dashboard. That's fine for magic links at launch volume. To move to a transactional provider later, change the `MAIL_*` values (most offer SMTP), with no code change.
- Requires SPF, DKIM and DMARC on `cookdrop.app` (docs/DEPLOY.md).

## D19 Brand: the "C in a pan" logo (2026-12-29)

- Built from the brand spec (concept E) as React components in `components/logo.tsx`, never images in the app. The geometry uses a 120 viewBox in two versions: standard, and a heavier one under 24 px. The pan takes `currentColor`, so the light (ink), dark (cream) and on-tomato (white) variants are just a text colour. The C is always tomato.
- Wordmark: lowercase `cookdrop` in Fraunces 700, -0.02em, automatic optical size (Fraunces loads as a variable font with the `opsz` axis). `.app` only where the web address matters (footer, emails). Running text still says "Cookdrop".
- Lockup: icon 1.3× the font size, gap 0.28×. Header 22 px, 26 px from 1024 px (`SiteHeader`); footer 18 px (`SiteFooter`, storefront "Made with").
- Primary buttons keep the AA-safe `#C9461F` (D12). The spec's tomato `#E4572E` with white text is 3.7:1, below AA for button text. Tomato stays for the logo and accents.
- Icons: `app/icon.svg` and `app/favicon.ico` use the small geometry on tomato; `app/apple-icon.png` is a full-bleed square, which iOS rounds itself. Emails use a PNG of the lockup (`public/brand/cookdrop-wordmark.png`), because mail clients strip SVG.
- Left out for now: the mono variant (for PDF watermarks, when PDFs exist).

## D20 Images leave storage when the app stops using them (2026-12-30)

- Every upload is recorded in `uploads` before the file is stored, so no file in the bucket is untracked.
- A save that replaces or removes an image, or a deleted recipe or product, deletes the old file at once. Exception: when something else of the same creator still uses it.
- Uploads that are never saved (replaced or removed before saving, or the editor closed) are swept after 24 h. The sweep runs per creator after each upload and save (`after()`, so it never slows the response). No cron job needed. The 24 h grace means an open editor can still save its photo.
- A failed delete stays recorded and is retried by the next sweep. The table has no foreign key, so rows outlive a deleted creator. Account deletion (later) must sweep with no grace period.
- Files uploaded before this change aren't recorded. Those still in use are deleted normally when replaced; never-saved ones from the test period stay.

## D21 Account deletion (2026-12-30)

- Settings at `/account`, linked from the library header and the studio profile page. Signed-in users ask for deletion there and get a confirmation link by email: single-use, 30 minutes, stored only as a SHA-256 hash in `verification`. A new request voids the old link. Rate limit: 3 an hour.
- The link opens `/account/delete`, which needs a tap, so email scanners can't trigger it. The link alone is enough (it proves control of the email, as a login does), so it works on any device.
- Order of work:
  1. Close the Stripe payout account (v2 `close`, recipient configuration). If Stripe refuses, e.g. money is still on its way, nothing is deleted and the user sees why.
  2. In one transaction, record all the creator's image paths in `uploads` (including files from before tracking), then delete the user. That cascades to sessions, auth accounts, the creator, recipes and products.
  3. Purge the files of every deleted creator. A failed file delete stays recorded and is retried on the next deletion.
  4. Clear the storefront cache tags, send a "your account is deleted" email, and clear this browser's session cookie.
- The handle is free for someone else straight away. Revisit if impersonation becomes a concern.
- Magic-link tokens left in `verification` hold the email until they expire (24 h at most). Rate-limit keys are hashed.
- M4 must extend this: orders and invoices are kept for German tax retention (10 years), anonymised, not deleted. Decide whether buyers keep access to a deleted creator's cookbooks they paid for.

## D22 Links from Instagram straight to a cookbook or recipe (2026-12-31)

- **Use case:** a creator posts a reel and links the cookbook, or the recipe in the video, so viewers can buy. Instagram makes links clickable only in the bio, story link stickers and DMs; caption and comment links aren't. So creators need easy-to-copy links for the storefront, each cookbook and each recipe.
- **Links go to our pages, never straight to Stripe Checkout.** Checkout sessions expire and can't tell an owner from a new buyer. Our page carries the preview, the price and (M4) the withdrawal waiver; checkout is one tap from there.
- **Recipe links:** `/@handle/cookbook/r/recipe`. A free preview shows the full recipe. A locked recipe shows a teaser: photo, title, times, servings, diets, the number of ingredients and steps, and "Unlock with <cookbook> — <price>". The teaser query never selects ingredients or steps (tested). A recipe in several live cookbooks links via the oldest one.
- **Copy and Share buttons:** on the studio home (storefront), on each published product and on each recipe in a live product. Share opens the phone's share sheet (Instagram story, DM); Copy falls back to a prompt in old in-app browsers.
- **A single recipe for sale is a one-recipe cookbook.** No new product type; checkout, tax and access stay one flow.
- **Next:** M4 makes the button buy, then `?ref=` attribution on orders (which reel sold).

## D23 Checkout, tax, transfers and access (M4 part 1, 2026-12-31)

- **M4 is built in two parts.** Part 1: one-off cookbooks, end to end. Part 2: subscriptions (D24).
- **Inline prices instead of synced Stripe Products and Prices** (changes the spec's "Products and prices" row). Each Checkout Session carries `price_data` with the amount, `tax_behavior: 'inclusive'`, the tax code and our ids. There's no sync code and no Price to archive when a price changes; `products.stripe_product_id` and `stripe_price_id` are dropped. Checked against the CookDrop sandbox on 2026-12-31.
- **Tax:** Stripe Tax with the platform liable (`liability: self`), and invoices issued by the platform (`issuer: self`). The tax code is one constant (`TAX_CODE`, standard-rate electronically supplied services) until the tax advisor confirms it. Adaptive Pricing is off, so the split and the transfer use the product's currency.
- **Webhook:** `/api/stripe/webhook` takes snapshot events for `checkout.session.completed`, `…async_payment_succeeded` and `…async_payment_failed`, with its own signing secret (`STRIPE_WEBHOOK_SECRET`). It logs each event and re-reads the session from Stripe. The order and access go in one transaction keyed by the session id; then the transfer goes out with idempotency key `transfer_<order id>`. A failed transfer, or a fee that isn't there yet, returns 500 so Stripe retries. Access never waits for the transfer. Lost emails don't trigger retries.
- **Buyers don't need an account to pay.** The webhook uses the signed-in buyer who started Checkout, or the account with the email typed in Checkout, or creates one with `email_verified = false`.
- **Success-page sign-in is one tap, not automatic** (the spec says automatic). The tap sends a POST, so link previewers can't use it. It only works for an account the purchase created, while that account is still unverified, within 60 minutes, and once. A server-only Better Auth endpoint (never on an HTTP route) creates the session. When the email's owner first logs in by magic link, Better Auth deletes every session of that unverified account. So someone who pays with another person's email gets no lasting access to that account. Existing accounts use the emailed link.
- **The welcome email is a magic link** that goes through the login token code, opens the cookbook and works for 24 hours. Stripe sends the receipt.
- **The withdrawal waiver moved here from M6:** a required checkbox above the buy button, checked by the browser and the server. Its time is stored in `orders.withdrawal_waiver_at` (via session metadata).
- **Access** means an open entitlement (D24) on any product that contains the recipe, or owning the recipe. Buyers keep access when a cookbook is archived. Unpublished recipes are hidden from buyers. `/r/<id>` shows the full recipe; M5 adds the scaler and cook mode.
- **Orders outlive accounts.** Deleting a buyer, product or creator sets those links to null; the order keeps its Stripe ids and amounts, with no email, for the books.
- **Creators can't buy their own cookbook.** Checkout also refuses when the creator's payouts aren't `ready`.

## D24 Vault subscriptions (M4 part 2, 2026-12-31)

- **Checkout in subscription mode** with the same inline price plus `recurring: { interval }`, `subscription_data.invoice_settings.issuer: self`, and our ids, the buyer id and the waiver time in subscription metadata (renewals have no session, so every invoice carries them). A subscriber keeps the price they joined at when the creator changes it later.
- **One order per paid invoice**, keyed by `orders.stripe_invoice_id`, each with its own split and transfer (`transfer_<order id>`). The first invoice's order also stores its Checkout Session id, so the success page and the one-tap sign-in work as for cookbooks. `invoice.paid` and `checkout.session.completed` both run the same code (re-reading the invoice from Stripe), so either may arrive first. `orders.stripe_checkout_session_id` becomes nullable.
- **Renewals find their buyer** through the subscription's earlier orders, not the invoice email, so changing the email in the portal doesn't create a new account. Only the first invoice sends the welcome email.
- **Access is open** when the entitlement is `active`, or `past_due` while Stripe retries the card, and `current_period_end` hasn't passed (null for cookbooks). This is the spec's `has_recipe_access` rule. `customer.subscription.updated/deleted` and `invoice.payment_failed` re-read the subscription and copy its status and period end; `canceled`, `unpaid`, `paused` and `incomplete` close access. Revoked access (refund, lost dispute) stays revoked.
- **Access is granted only by the call that turns an order paid**, so a late repeat can't reopen access that was taken away; paying again reopens it (an upsert, also fixing re-buying a cookbook after M6 revokes one).
- **A failed renewal** makes access past due and emails the buyer once per invoice (first attempt) with a link to `/account`. A failed first payment (SEPA) marks the order failed and emails like a one-off failure.
- **Customer Portal per subscription** from `/account`: each subscription has a "Manage" button that opens the portal for the customer paying it. Guests who buy twice can end up with two Stripe customers, so one portal per user would miss subscriptions.
- **Deleting an account cancels subscriptions first**: the user's own, and for a creator every subscription to their vaults (their products are deleted with them). If Stripe refuses, nothing is deleted. No refund for the unused part of the period yet (open item).
- **Test clock check:** the exact calls were run against the CookDrop sandbox on 2026-12-31. A subscription renewed on a test clock gives a second paid invoice that reads as a renewal with the next period end, its own charge and fee. The portal opens.

## D25 The vault (M5, 2027-01-01)

- **Recipe math is pure and in one place:** `lib/recipes/units.ts` (unit spellings, Metric ↔ US, adding quantities), `scale.ts` (scaling, the spec's display rounding), `shopping.ts` (merging, aisles), `step-ingredients.ts` (cook mode). Volume and weight never convert into each other; spoons, pinches and pieces stay as written.
- **Units as written until the buyer picks:** a recipe shows the creator's units; choosing Metric or US converts what belongs to the other system. Servings and the choice are remembered per recipe in local storage (in memory where storage is blocked), so cook mode uses the same scale.
- **The shopping list is built on the server** from the recipe id, servings and system; the browser never sends ingredients. Adding merges into unchecked rows with the same name and compatible units, under a per-buyer lock so two taps can't duplicate rows. Amounts are stored unrounded and rounded when shown; aisles are worked out when shown (English keywords for now). At most 300 rows.
- **Recipe opens: one row per buyer and recipe** (first and last open), written after the response. The creator reading their own recipe isn't counted.
- **Search builds the text vector in the query** (title, ingredient names, tags; `simple` dictionary, prefix matching, plurals folded) instead of a stored column: a stored one needs an immutable wrapper function, and the query is already limited to one buyer's recipes. Revisit with an index if a buyer ever owns thousands of recipes. Filters and query live in the URL.
- **Search and favourites show bought recipes only;** creators reach their own drafts from the studio. The recipe page, cook mode and the shopping list also open the creator's own recipes.
- **Cook mode** keeps the screen awake with the Wake Lock API (asked again when the tab comes back) and says so when the browser can't. Timers store an end time, so a locked phone doesn't stop them; the alarm is vibration plus a generated tone, with audio unlocked by the tap that started the timer.
- **Buyer bottom nav** (Library, Search, Shopping list, Account) in the buyer header: a bottom bar on phones, inline from 768 px.
- **Later:** offline recipes (M8 service worker), dark mode (M8), German aisle keywords (M8).

## D26 Refunds, disputes and the admin panel (M6 part 1, 2027-01-01)

- **One rule for the creator's share after money goes back:** share = `creator_amount − round(creator_amount × taken ÷ amount_total)`, taken = refunded + what an open or lost dispute holds (`creatorShareAfter()` in `lib/stripe/split.ts`). `charge.refunded`, `charge.dispute.created` and `charge.dispute.closed` all run `settleCharge()`: re-read the charge and its dispute, write the order's refunded amount and status, then reverse transfers or send a new one until the creator holds exactly that share. What they hold is read from the order's transfers (`transfer_group = order_<id>`); idempotency keys include the amount before the change. So repeats, out-of-order events and refunds made in the Stripe Dashboard all end in the same place.
- **Dispute money** comes from the dispute's balance transactions (withdrawn, reinstated), not a status list. Inquiries hold nothing: the order shows `disputed`, the creator keeps their share.
- **Order status:** `dispute_lost` > `disputed` > `refunded` > `partially_refunded` > `paid`; a won dispute goes back to the last two.
- **Access ends on a full refund or a lost dispute,** only if that order gave the access (`entitlements.source_order_id`). A subscription whose access ends this way is canceled too. A refund that arrives before the creator's first transfer: the transfer goes out in full, then is settled right away.
- **Admins refund from `/admin/orders/<id>`** (full or partial); the action only calls `refunds.create` (key `refund_<order>_<refunded so far>_<amount>`), the webhook applies it. The spec's policy (14 days, fewer than 3 recipes opened) is shown, not enforced.
- **The platform bears Stripe's fees on refunds and dispute fees;** the creator only returns their share.
- **Admin panel basics:** `/admin` (money per currency incl. "kept by the platform" to reconcile with Stripe, orders by status, open disputes), `/admin/orders` (search by email, @handle, order id or any stored Stripe id), `/admin/creators` (suspend/reactivate, fee for future sales). Non-admins get the not-found page; every admin DAL function checks the role again. Every admin is emailed when a dispute opens.
- **Schema:** `orders.creator_amount_reversed`; `orders.stripe_charge_id` is unique (the webhook finds orders by charge).

## D27 Legal pages, privacy and content reports (M6 part 2, 2027-01-01)

- **No cookie banner** (changes the spec): the only cookie is the login session (essential), analytics are cookieless (PostHog EU), and local storage holds only what the buyer chose (servings, units), which § 25 (2) TDDDG exempts. The privacy policy says so. Anything that stores on the device for analytics or ads needs a banner with "Reject all" as easy as "Accept all" first. Confirm with the lawyer.
- **Legal pages** at `/legal/imprint`, `/privacy`, `/terms`, `/creator-terms`: one static route, texts in `messages/*.json` (German arrives with M8), business details in one `LEGAL` constant in `lib/config.ts`. Each page shows a draft notice while a detail is still "[…]". Templates for the lawyer; they describe what the app really does (processors, retention, refund rule, subscription cancel, proportional share on refunds, DAC7). Links in every footer, "By buying you accept…" under the buy button, "By claiming your link you accept the creator terms" at onboarding.
- **Content reports** (DSA Art. 16) replace D11's `content_reports` shape: the reported page is stored as a path (storefront, cookbook or preview), plus reason, explanation, name, email and a good-faith confirmation. Anyone can send one from "Report this content" on storefronts, product and preview pages (5 per hour per IP); the sender gets a receipt email. `/admin/reports` lists open reports first; admins act (ask the creator, suspend), answer by email and close the report.
- **Download my data** on `/account`: one JSON file with the account, purchases, access, favourites, opens, shopping list, and for creators their profile, recipes, products and sales (without buyer details). A GET route, rate limited, never cached.
- **Backups:** their own AWS bucket and key (not the app's); the restore test is written out in DEPLOY § 6.

## D28 Discount codes and the sales dashboard (M7 part 1, 2027-01-01)

- **One Stripe Coupon per code, no Promotion Codes** (changes the spec). Promotion Code texts are unique across the platform account, so two creators couldn't both use `SUMMER20`. `discount_codes` holds the text (case-insensitive; unique among a creator's active codes, so a stopped code's text can be reused) and is the only gate: checkout applies `discounts: [{ coupon }]` only after the code is checked for this product. Stripe still enforces `max_redemptions` and `redeem_by`. No `applies_to` (inline prices make a new Stripe Product per session, D23) and no `allow_promotion_codes`.
- **Buyers apply a code** with `?code=` or the "Have a code?" field on the product page (a plain GET form). The buy bar shows the new price; a code that doesn't work shows a note and the normal price; checkout checks it again and stores it on the order (`orders.discount_code`, only when a discount was given).
- **Subscriptions: first payment only** (`duration: once`). **A discounted price must be 0 or at least €0.50**, Stripe's minimum charge (checked in the sandbox 2027-01-01). 100 % off gives a paid order of 0 and no transfer.
- **Codes can't be edited, only stopped.** Stopping marks the row inactive (that alone stops it), then deletes the coupon in Stripe. Uses are counted from paid orders since the code was made.
- **Sales dashboard** (`/studio/sales`): a sale is an order that was paid (paid, refunded in part or full, disputed, dispute lost), dated by `paid_at`, in Berlin days (`TIME_ZONE`). Gross = total − refunded; earnings = `creator_amount − creator_amount_reversed`. Cards for today, 7 days, 30 days, all time per currency; active subscribers; a 30-day earnings line in plain SVG with a table view; the latest 50 sales (no buyer details beyond country) and a CSV of all (formula-safe cells); top recipes by buyers who opened them; views → checkouts → sales per product for 30 days (first purchases only).
- **Views and checkouts are daily counters** (`product_stats`), written after the response: a view when the buy bar renders for anyone but the creator (crawlers and link previewers skipped by user agent), a checkout when a Checkout Session is created. Nothing is stored about the visitor.
- **Studio home** shows today, 7 and 30 days; the studio nav gains "Sales" (six items on phones).

## D29 Reviews and creator emails (M7 part 2, 2027-01-01)

- **Reviews** need open access and 3 opened recipes of that product (fewer if it has fewer). One per buyer and product; sending again updates it (the creator's reply stays). Shown as "Verified buyer" only. 10 per day per buyer. The creator replies once, no edits. Admins hide and unhide; hidden reviews leave the product page and its average. Reviews are deleted with the buyer's account and included in their data download.
- **"New sale"** goes to the creator each time an order becomes paid (renewals too), showing the amount paid; earnings are on the Sales page. A switch on `/studio/sales` turns it off (`creators.notify_on_sale`).
- **Cron jobs** (`/api/cron/[job]`, Bearer `CRON_SECRET`, Ploi scheduler): `payout-reminders` hourly (once per creator, 24 h to 14 days after sign-up, payouts not ready, not suspended); `new-recipes` weekly (recipes newly published in a published vault, one email per vault to subscribers with open access). Both mark rows before sending, so a failure skips an email rather than sending it twice. "New recipes" uses `product_recipes.announced_at`, preserved when a product is saved; rows from before the migration count as announced.
- **The welcome email is sent before the creator's transfer** so a transfer retry can't lose it (it was only sent on the call that marked the order paid).

## D30 AI recipe import (M7 part 3, 2027-01-01)

- **Claude Opus 5.6 at effort `low`** with a Zod-validated structured output and server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). Opus 5.6 needs the Anthropic organization on 30-day data retention (not zero data retention). Low effort keeps an import under the spec's 15 s; it's extraction, not reasoning.
- **In the editor, not a separate page:** a panel fills the current draft; autosave stores it. Rows needing review are outlined in amber until an amount is entered (matched by ingredient text, so reordering keeps the mark). The output is clamped to the recipe schema before the editor sees it.
- **`ai_imports`** logs each import (spec fields). 50 per creator per day. `ANTHROPIC_API_KEY` is optional: without it the panel says import isn't available.
- **The caption is untrusted text:** it goes inside tags with an instruction to treat it as data; the output can only ever be a recipe draft the creator reviews, so a prompt injection can at worst produce a wrong draft.

## D31 No transfer group on the charge (fix, 2027-01-02)

- Checkout no longer sets `payment_intent_data.transfer_group`. Stripe refuses a transfer that sets `transfer_group` when its `source_transaction` already has one, so every creator transfer on cookdrop.app failed ("You cannot use `transfer_group` if the `source_transaction` already has one set"): orders were paid, but no share was sent and the Sales page showed €0 earned. The creator's transfers keep `order_<id>`, which refunds and disputes use to find them (D26). A unit test checks that no Checkout Session sets a transfer group.
- The 5 test orders paid before the fix (2026-12-31 to 2027-01-01) can never get a transfer: their charges keep the old group. They stay as test data without a creator share.

## Open: needs the user

- Stripe tax code for digital cookbooks and subscriptions: confirm with the Steuerberater (stored in one constant).
- Legal page details: fill in `LEGAL` in `lib/config.ts` (name, address, phone, VAT ID); the lawyer approves the texts and the no-banner decision (D27).
- When a creator deletes their account, their subscribers are canceled at once: refund the unused part of the period, or not?

## D32 Cookbook PDF and link preview images (M8 part 1, 2027-01-02)

- **`GET /api/pdf/<product>`**, signed in, for anyone who can open the cookbook (the library rule) and for its creator. Everyone else gets 404; signed out goes to log in. Published recipes only, in the product's order.
- **One file per buyer and cookbook**, because the footer prints "Licensed to <email>" (spec). Stored at `pdf/<product>/<user>-<random>.pdf`; `pdf_exports` holds the path and a version hash of everything printed (product, each recipe's `updated_at` and order, creator name, handle and links, the buyer's email, the language, a layout number). A change builds a new file and deletes the old one. No foreign keys, like `uploads` (D20): a sweep after each build, and on account deletion, removes files whose user or product is gone or whose access ended. No cron job.
- **Limits:** 10 new files per user per hour; stored files download freely. Two taps build once (in-process single flight).
- **Rendering:** `@react-pdf/renderer` (4.9.2). Photos are converted from WebP to JPEG (≤ 1000 px) by sharp, 4 at a time. Fonts are Inter and Fraunces TTFs in `assets/fonts` (SIL OFL), shared with the preview images; full Inter, so ⅓ and ⅔ print. Amounts print as the creator wrote them (the recipe's own servings and units). The contents' page numbers come from a first, silent render pass. A 35-recipe cookbook with photos builds in about 4.5 s locally (spec: under 20 s).
- **react-pdf quirk:** a line height set on the page hides the fixed footer with page numbers, so the line height sits on a wrapper inside each page.
- **Links in the PDF** only for `https://` URLs (a creator's links are checked on save, this is a second guard).
- **Preview images:** `opengraph-image` routes for the storefront (cover, round avatar, name, `cookdrop.app/@handle`) and the product page (cover, title, creator, price), 1200×630 PNG, brand colour when there's no cover. Stored images are converted once and cached (`'use cache'`, paths never change content). They replace the raw WebP cover in `og:image`, which some apps don't show.
- **Fix on the way:** shopping-list rows added together shared one `created_at`, so their order could change (a test failed once because of it). Rows of one add are now a microsecond apart, in recipe order.

## D33 German, picked by setting then browser (M8 part 3, 2027-01-02)

- **Order (user's choice):** the visitor's pick (`NEXT_LOCALE` cookie, one year, httpOnly) → `Accept-Language` (weighted; any German → German) → English. One pure function, `pickLocale` in `lib/i18n/locale.ts`, used by the proxy, Server Actions and route handlers.
- **URLs unchanged:** `proxy.ts` rewrites every page request to `/<locale>/…` (and `/@handle` to `/c/handle`, moved here from `next.config.ts` because the proxy runs before config rewrites). Pages live in `app/[locale]`; the root layout's `generateStaticParams` returns `en` and `de`, so public pages stay prerendered, one copy per language. Pages read the language with `next/root-params`; Server Actions and route handlers can't, so `i18n/request.ts` falls back to the cookie and header. Responses vary on `Cookie, Accept-Language`. The proxy skips `/api`, `/media`, `/_next` and real file types only (handles may contain dots).
- **Switch:** "English · Deutsch" in every footer (each name in its own language); `/account` adds "Automatic". A signed-in choice is stored in `user.locale` (null = automatic) and restored into the cookie at login. Switching reloads the page: the prerendered shell is per language, so a `refresh()` can't swap it.
- **Emails** go out in `coalesce(user.locale, user.seen_locale)`. `seen_locale` is written at login and by checkout (new buyers). Request-time emails use the request's language; the checkout's language travels in the Stripe session metadata to the webhook and the welcome email, and is passed to Stripe Checkout. Email HTML has `lang` set. DB checks allow only `en`/`de` in both columns.
- **Formatting:** prices, dates and amounts follow the language (German decimal comma in ingredients). Kitchen units display in German (EL, TL, Prise…); German unit words and ingredient names are understood when parsing and for aisles. Recipes themselves are never translated.
- **Legal texts** translated into German with the draft notice kept; the privacy text now names the language cookie (at most two cookies, both for features the user asked for, so still no banner).


## D34 Navigation: one home per person, account inside the studio (2027-01-02)

- **Home:** a signed-in person's home is `/studio` if they have a storefront, else `/library` (`homePath` in `lib/dal/home.ts`). The proxy sends `/` with a session cookie to `/home`, which redirects there (a dead session's cookies are cleared and the visitor sees the home page). So the logo on every page, `/`, `/login` (which also honours `?next=`) and the magic link all land there, and a signed-in person never sees "Log in".
- **Creators' account is in the studio** at `/studio/account`, under Profile in the side nav; `/account` redirects creators there (emails and Stripe's return URL keep working). Buyers keep `/account` under the buyer nav. The content is one shared component.
- **Phones:** the studio's bottom bar has five tabs (Home, Recipes, Products, Sales, Account); Profile, Payouts, Discount codes, Reviews and My library are listed at the top of the Account page, and the Account tab stays lit on those pages. The desktop side nav shows everything, with My library (and Admin for admins) at the bottom.
- **Log out** lives on the Account page only (it was also on the studio home). Creators on buyer pages get a "Studio" button in the header.

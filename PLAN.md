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
| M4 | Webhook writes in `db.transaction`; idempotency per D11. Built in two parts (cookbooks, then subscriptions); inline prices; one-tap success sign-in; withdrawal waiver moved here from M6 (D23); one order per subscription invoice, Customer Portal per subscription moved here from M6 (D24) |
| M6 | Waiver checkbox and Customer Portal already done in M4. Built in two parts (money, then legal and privacy). Also: test a backup restore |
| M7 | Discount codes use Stripe Coupons only, no Promotion Codes (D28). Built in three parts (money, reviews and email, AI import) |
| M8 | Built in three parts (PDF and preview images; PWA, dark mode and speed; German) |
| M5 | As spec |

---

## Now: get cookdrop.app running as the test environment (D16)

Order matters: each step unblocks the next. **You** = Ploi, DNS or a provider dashboard; **me** = code or a check from here. Guide: `docs/DEPLOY.md`.

1. [x] **You:** Ploi site `cookdrop.app`, database `cookdrop_staging`, migrations run (2026-12-22).
2. [x] **You:** DNS: `A @ → server IP`; Let's Encrypt certificate in Ploi. Also nginx `X-Real-IP` and `client_max_body_size 12m` (DEPLOY § 3), and update the Ploi deploy script to the one in DEPLOY § 5 (with `npm run env:check`).
3. [ ] **You:** email over SMTP (D18): server `.env` `MAIL_HOST=mail.privateemail.com`, `MAIL_PORT=587`, `MAIL_USERNAME=hi@cookdrop.app`, `MAIL_PASSWORD`, `MAIL_ENCRYPTION=tls`, `MAIL_FROM_ADDRESS=hi@cookdrop.app`, `MAIL_FROM_NAME=Cookdrop`. Check the SMTP login with the one-liner in DEPLOY § 4. Make sure SPF, DKIM and DMARC exist for `cookdrop.app`.
4. [ ] **You:** AWS storage (D17): create the IAM user `cookdrop-app` with the policy in DEPLOY § 4 (only `cookdrop/*` in the shared bucket) and an access key. Server `.env`: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION=eu-central-1`, `AWS_BUCKET`, `AWS_USE_PATH_STYLE_ENDPOINT=false`. No bucket changes.
5. [ ] **You:** Stripe: server `.env` `STRIPE_SECRET_KEY` = the same CookDrop test key as `.env.local`. The event destination (already made) points to `https://cookdrop.app/api/stripe/connect-webhook`.
6. [ ] **You:** Stripe Connect platform setup: open `dashboard.stripe.com/acct_1Uk9ZELllWAOj7jj/settings/connect/platform-setup` and finish every step (marketplace; you collect payments and pay sellers; Express dashboard; platform handles fees and losses). Today v1 Connect works but Stripe still refuses Accounts v2 accounts with `non_connect_platform_accounts_v2_access_blocked`.
7. [x] **Me:** replaced the deprecated React Email packages (5 high advisories) with escaped HTML templates and hand-written plain text (2026-12-22).
8. [x] **You:** deploy. `npm run env:check` must print "Environment OK." Leave `NEXT_PUBLIC_SENTRY_DSN`/`NEXT_PUBLIC_POSTHOG_KEY` blank until you have those accounts. Done 2026-12-29: daemon on 3001, https with Let's Encrypt, http and www redirect to https://cookdrop.app.
9. [ ] **Me + you:** smoke test on cookdrop.app: magic-link email arrives, claim a handle, upload a photo, create and preview a recipe, view the storefront on a phone.
10. [ ] **Me + you:** Stripe plugin: authenticate `plugin:stripe:stripe` via `/mcp`, then I run the integration planner and review M3 against it.
11. [ ] **Me + you:** M3 acceptance on cookdrop.app with Stripe test data (onboarding → "Payouts ready"; abandon → "Finish setup" → resume; Express Dashboard opens). Then M3 is done and M4 (checkout, tax, transfers) starts.

## Current milestone: M8 Polish: PDF, PWA, performance, German

**Goal:** a buyer downloads their whole cookbook as a PDF in one tap, opens recipes they've seen before with no signal, and installs Cookdrop on their home screen. Links shared on Instagram or WhatsApp show a proper preview card, the app is fast on a mid-range phone, and it speaks German.

Built in three parts. **Part 1:** PDF export and Open Graph images. **Part 3:** German (built second, at your request). **Part 2:** PWA and offline, dark mode for the buyer app (spec: design table), performance pass (Lighthouse).

### Decisions for part 1 (logged as D32 in DECISIONS.md)

- **Route:** `GET /api/pdf/<productId>`, signed in. It works for anyone who can open the product (the library's access rule) and for the creator who owns it, so they can check how it looks. It includes published recipes only, in the product's order.
- **One file per buyer and cookbook:** the footer says "Licensed to <buyer's email>" (spec), so the file can't be shared between buyers. It's cached in storage at `pdf/<product>/<user>-<version>.pdf`. The version is a hash of everything printed: the product, each recipe's `updated_at`, the creator's name, handle and links, and the buyer's email. Any change makes a new file, and the old one is deleted.
- **`pdf_exports` table** (user, product, path, version), with no foreign keys (like `uploads`, D20), so rows outlive deleted accounts and products. After each new file, a sweep deletes files whose user or product is gone or whose access ended (refund, lapsed subscription). Account deletion runs the same sweep. No cron job.
- **Limits:** 10 new files per user per hour (downloading a cached file doesn't count). Two taps on the same cookbook share one build (in-process single flight).
- **Photos** are read from storage and converted to JPEG at most 1000 px wide by sharp (react-pdf can't read WebP), 4 at a time.
- **Fonts:** Inter and Fraunces as TTF files in `assets/fonts` (SIL Open Font License), used by both the PDF and the Open Graph images. Full Inter, so fractions like ⅓ print.
- **Layout (spec):** a cover (cover photo, title, creator), contents with page numbers, one recipe per page (photo, time and servings, ingredients as written, numbered steps with timers), and a last page with the creator's links. Footer on every page: "Licensed to …" and the page number. Page numbers come from a first, silent render pass.
- **Button:** "Download PDF" on the cookbook in `/library`. The product page already says "Includes a PDF".
- **Open Graph images:** generated `opengraph-image` routes for the storefront (cover, round avatar, name, `cookdrop.app/@handle`) and the product page (cover, title, creator, price). 1200×630 PNG, cached with the creator's cache tag so a profile edit updates them. They replace today's `openGraph.images` (the raw WebP cover, which some apps don't show).

### Files (part 1)

- **DB:** migration `0012_m8_pdf_exports`.
- **PDF:** `lib/pdf/document.tsx` (react-pdf layout, pure: takes data and returns a buffer), `lib/pdf/export.ts` (version, cache, single flight, photos), `lib/dal/pdf.ts` (what to print, the exports table, the sweep), `app/api/pdf/[productId]/route.ts`.
- **OG:** `lib/og.tsx` (shared card and image loading), `app/c/[handle]/opengraph-image.tsx`, `app/c/[handle]/[product]/opengraph-image.tsx`.
- **Other:** `assets/fonts/*`, the button on `app/library/[productId]/page.tsx`, the sweep in account deletion.

### Tests (part 1)

- **Unit:** version hash (changes with each input and stays the same otherwise), file name.
- **DB:** who may download (buyer, other buyer, anonymous, owner, refunded buyer); first download builds and stores, second serves the cache; a recipe edit or email change builds a new file and deletes the old one; the sweep; the hourly limit. A 35-recipe cookbook with photos builds in under 20 s (acceptance).
- **E2E:** a buyer downloads the PDF from the library (it's a PDF, with the title); a stranger gets refused; storefront and product pages link a 1200×630 PNG Open Graph image.

Part 1 built and tested automatically (2027-01-02): 465 unit/DB tests (new: version hash; who may download, build then cache, rebuild on a recipe or email change with the old file deleted, the sweep, the hourly limit, and the 35-recipe acceptance test: about 4.5 s with photos); E2E 78/78 on both profiles (new: a buyer downloads the PDF from the library, another buyer gets 404, signed out goes to log in; storefront and product pages link a 1200×630 PNG preview). PDF pages and preview cards checked by eye; the button checked at 375 px.

**Before deploying part 1:** nothing to set up; the deploy runs migration `0012_m8_pdf_exports` and installs `@react-pdf/renderer`.

**Manual run on cookdrop.app:** open a bought cookbook in `/library` on a phone and tap "Download PDF": the file opens with the cover, contents with page numbers, one recipe per page with photos, the creator's links last, and "Licensed to <your email>" with page numbers in every footer. Tap again: it comes at once (cached). Paste a storefront link and a cookbook link into WhatsApp or an Instagram DM: the preview shows the cover, avatar and name (or the cookbook title and price).

### Part 3: German (decisions logged as D33 in DECISIONS.md; built before part 2, at your request)

- **Which language (your choice, 2027-01-02): the setting first, then the browser.** Order: the language the visitor picked (a cookie, `NEXT_LOCALE`, one year) → the browser's `Accept-Language` (any German → German) → English.
- **Where you pick:** a small "English · Deutsch" switch in the footer of every page, for visitors too (a follower with an English phone can still read a German creator's page), and the same setting on `/account` with a third option, "Automatic (browser)". For a signed-in user the choice is saved on the account (`user.locale`, empty = automatic) and put back in the cookie when they log in on another device.
- **URLs don't change.** `cookdrop.app/@marie` stays the one link for everyone. A `proxy.ts` picks the language and rewrites the request internally to `app/[locale]/…`; every page moves under `app/[locale]`, and the root layout's `generateStaticParams` returns `en` and `de`. So public pages stay prerendered, one copy per language (reading the cookie in each page would make every page render on demand, which part 2's speed goal can't afford). `/api`, `/media`, the icons and `global-error` stay outside.
- **Server Actions and route handlers** can't read the `[locale]` segment (Next limitation), so they use the same rule on the request's cookie and header (`lib/i18n/locale.ts`, one pure function shared with the proxy).
- **Emails in the recipient's language:** the account's choice, else the language they last used (`user.seen_locale`, written at login and checkout). Emails sent during a request (login link, account deletion, report receipt) use the request's language. The checkout passes its language to Stripe (Checkout's own page in German too) and to the webhook in the session metadata, so the welcome email matches.
- **PDF:** printed in the buyer's language (already part of the file version).
- **Numbers, money and dates** follow the language (`6,99 €`, `12,5 g`, `1. Januar 2027`).
- **Recipes stay as the creator wrote them.** Only the app is translated, not recipes. The shopping list also recognises German ingredient names (aisles) and units (EL, TL, Prise, Zehe, Stück, Bund, Dose, Scheibe, Zweig, Handvoll).
- **Legal pages** are translated from the English drafts and keep the "draft" notice. German is the version your lawyer reviews, since the business is German.

**Files:** `proxy.ts`; `lib/i18n/locale.ts` (pure: supported languages, pick from cookie and header); `i18n/request.ts`; move `app/*` pages into `app/[locale]/`; `components/language-switch.tsx` and `setLanguageAction`; migration `0013_m8_locale` (`user.locale` nullable without default, existing values cleared since nobody chose yet; `user.seen_locale`); email senders take the recipient's language; `messages/de.json`; German words in `lib/recipes/shopping.ts` and `lib/recipes/units.ts`.

**Tests:** unit (language picking: cookie wins, `de-AT,de;q=0.9` → German, unknown → English, junk cookie ignored; German aisles and units; German number formatting); DB (the setting saves on the account and clears back to automatic; emails go out in the recipient's language: `new sale`, `new recipes`, the welcome email from checkout metadata); E2E (a German browser sees German on the storefront, product page and library; the footer switch changes the language and it sticks after reload; the account setting follows the user to a new browser at login; an English browser sees English; every key in `en.json` exists in `de.json` and the other way round).

Part 3 built and tested automatically (2027-01-02): 505 unit/DB tests (new: language picking from cookie and `Accept-Language`; en/de keys identical and every message parses with the same arguments in both; German decimals, units, prices and aisles; the account setting, automatic and the email language in the DB; the buyer's and the creator's "new sale"/welcome emails each in their own language; "new recipes" and the payout reminder carry the recipient's language); E2E 84/84 on both profiles (new: a German browser gets German at the same URLs; the footer switch sticks after reload; the account setting follows the buyer to a new browser at login, already on the first page after login). German pages checked by eye at 375 px. Emails also carry `<html lang>` in the recipient's language.

**Before deploying part 3:** nothing to set up; the deploy runs migration `0013_m8_locale`. Routing moved from `next.config.ts` rewrites to `proxy.ts` (the `/@handle` rewrite included), so after the deploy check that `cookdrop.app/@<handle>` still opens a storefront.

**Manual run on cookdrop.app:** on a phone set to German, open your storefront: German. Tap "English" in the footer: English, and it stays English after reload. Log in, set German on `/account`, log in on another browser: German. Buy a test cookbook from the German page: Stripe Checkout is in German and the welcome email is German; the creator's "New sale" email is in the creator's language. Have your lawyer review the German legal texts.

**Left as is:** the alt text of the link preview images is English (it's read only by apps that show the card, and it has to be fixed per route at build time).

### Part 2 (after part 3, planned in detail when it starts)

- `manifest.ts` (name, icons 192, 512 and maskable, theme colour, standalone, start URL `/library`); a service worker (Serwist, D10) that caches the app shell and every recipe page and photo the buyer opens, cleared on logout; an "Add to home screen" hint after the second visit (iOS: Share → Add to Home Screen); dark mode for the buyer app and cook mode (storefronts stay light); Lighthouse mobile ≥ 90 performance and ≥ 95 accessibility on storefront, product and recipe page.

### Acceptance (from spec)

- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95 on storefront, product page and recipe page (part 2)
- [ ] A previously opened recipe works in flight mode (part 2)
- [x] The PDF of a 35-recipe cookbook generates in under 20 seconds and is cached (part 1): `tests/db/pdf.test.ts`, about 4.5 s with photos

## M7 Creator growth tools (built; manual acceptance pending)

**Goal:** creators grow sales on their own: discount codes they can drop into a reel (`?code=`), a sales dashboard whose totals match the orders table, reviews on product pages, the creator emails, and a pasted reel caption that becomes a recipe draft.

Built in three parts. **Part 1 (money):** discount codes, sales dashboard, studio home stats. **Part 2 (trust and email):** reviews (buyers, creator reply, admin hide), "New sale", "Payouts not set up" and "New recipes added" emails with the cron route. **Part 3 (AI import):** caption → draft recipe with the Anthropic API; needs an `ANTHROPIC_API_KEY`.

### Decisions for part 1 (logged as D28 in DECISIONS.md)

- **One Stripe Coupon per code, no Promotion Codes** (changes the spec). Promotion Code texts must be unique across the whole platform account, so two creators couldn't both have `SUMMER20`. Our `discount_codes` table holds the text (case-insensitive, unique per creator) and is the only gate: the server checks the code, then passes `discounts: [{ coupon }]` to Checkout. Stripe still enforces the use limit and expiry on the coupon (`max_redemptions`, `redeem_by`).
- **No `applies_to.products`:** our inline prices create a new Stripe Product per session (D23), so the product check is ours. **No `allow_promotion_codes`** either: Stripe's field would be useless without Promotion Codes.
- **Buyers get a code two ways:** the link `?code=MARIE20` (from a reel) or a small "Have a code?" field on the product page, which reloads the page with `?code=`. The buy bar then shows "MARIE20: €15.20 instead of €19.00" and sends the code along; an unknown or expired code shows a short note and the normal price.
- **Subscriptions: the code applies to the first payment only** (`duration: once`).
- **A code must leave 0 or at least €0.50** (Stripe's minimum charge; checked in the sandbox on 2027-01-01). 100 % off works: the order is paid with 0 and no transfer.
- **Creators can't edit a code**, only deactivate it (and make a new one). Deactivating marks it inactive in our table first (that alone stops it), then deletes the coupon in Stripe.
- **The code is stored on the order** (`orders.discount_code`, spec) when a discount was given; uses shown in the studio are counted from orders.
- **Sales dashboard at `/studio/sales`:** a sale is an order that was paid (paid, partly or fully refunded, disputed, dispute lost), dated by when it was paid, in `Europe/Berlin` days. Gross = total − refunded; earnings = `creator_amount − creator_amount_reversed`. Cards for today, 7 days, 30 days and all time; active subscribers now; a 30-day daily earnings chart drawn as plain SVG (no chart library); the last 50 sales with CSV export of all; top recipes by buyers who opened them; views → checkouts → sales per product for 30 days.
- **Views and checkouts are daily counters** per product (`product_stats`), written after the response: a view when the buy bar renders for someone other than the creator (known bots and link previewers skipped), a checkout when a Checkout Session is created.
- **Studio home** shows sales count, gross and earnings for today, 7 and 30 days, and gains "New discount code". The studio nav gains "Sales"; codes are reached from Sales, the products page and the home page.

### Files (part 1)

- **DB:** migration `0009_m7_codes_sales`: `discount_codes`, `orders.discount_code`, `product_stats`.
- **Pure:** `lib/stripe/split.ts` gains `priceAfterDiscount()` and the minimum-charge rule; `lib/csv.ts` (escaping, spreadsheet-formula guard); `lib/dates.ts` (end of a day in Berlin).
- **Stripe:** `lib/stripe/discounts.ts` (create and delete a coupon); `lib/stripe/checkout.ts` takes an optional coupon and reads the code back.
- **DAL:** `lib/dal/discounts.ts` (own codes with uses, create, deactivate, find a code for checkout); `lib/dal/sales.ts` (summaries, chart, sales list and CSV rows, top recipes, funnel, counters).
- **Pages:** `/studio/codes` (list, create, deactivate), `/studio/sales` (+ `/studio/sales/export`), studio home stats; product page "Have a code?" and the buy bar price.

### Tests (part 1)

- **Unit:** price after discount and the minimum charge, CSV escaping, code input rules, end of day in Berlin.
- **DB (Stripe mocked):** codes are per creator and case-insensitive; inactive, expired, used-up, wrong-product and other creators' codes are refused; checkout stores the code on the order; dashboard totals equal sums over the orders table (with refunds and reversals); funnel counters; another creator's data never shows.
- **E2E:** `?code=` shows the discounted price in the buy bar; a bad code shows the note; the sales page and CSV download work for a creator with sales.
- **Manual (cookdrop.app):** create a 20 % code, buy with `?code=` from Germany: Stripe charges 80 % with VAT on the discounted price, the transfer equals `creator_amount`, `/studio/sales` totals match the order.

### Acceptance (from spec)

- [ ] A pasted caption becomes a reviewed recipe draft in under 15 seconds, with missing amounts flagged (part 3: built; check by hand with the API key)
- [ ] `?code=` pre-applies a discount and Stripe charges the discounted price with correct tax (part 1)
- [ ] Dashboard totals match the orders table (part 1)

Part 1 built and tested automatically (2027-01-01): 418 unit/DB tests (26 new unit: discount maths, code input, Berlin days, CSV; 8 new DB: codes, offers, use limits, dashboard totals against the orders table, funnel; 2 new webhook: code stored on the order, 100 % off without a transfer); E2E 68/68 on both profiles (new: `?code=` price and a bad code, sales page and CSV, codes page). Screens checked at 375 px. Stripe behaviour checked in the sandbox: a coupon on inline-price sessions in both modes, 100 % off, and the €0.50 minimum.

**Fixed on the way:** the timed "bio link to cook mode" E2E test sometimes clicked the cookbook page's own preview link while the library was still loading (the desktop failures of the last two runs). It now waits for the library and clicks its `/r/<id>` link.

**Before deploying part 1:** nothing new to set up; the deploy runs migration `0009_m7_codes_sales`.

**Manual run on cookdrop.app:** in `/studio/codes` create `TEST20` (20 %) for a cookbook; check the coupon appears in Stripe → Product catalogue → Coupons. Open the cookbook with `?code=test20`: the bar shows €15.20 for a €19 book. Buy with card `4242…` and a German address: Checkout shows the discount, VAT is 19 % of €15.20 (€2.43); the order in `/admin` shows the code; the transfer equals `creator_amount`. `/studio/sales` today: 1 sale, €15.20 gross, earnings equal to the order's creator amount; the CSV has the same row. Stop the code: the page shows the normal price again and the coupon is gone from Stripe.

### Part 2: reviews and creator emails (decisions logged as D29)

- **Reviews:** a buyer with open access who has opened 3 of the product's recipes (fewer if it has fewer) rates it 1–5 with an optional comment (500 characters) from the product in `/library`. One review per buyer and product; sending again updates it. 10 per day per buyer (spec). Shown as "Verified buyer", never a name or email.
- **Product page:** average and count, and the 10 latest visible reviews with the creator's reply. Cached per product (`reviews:<id>` tag), cleared by every review change and by account deletion.
- **Creator reply** at `/studio/reviews` (linked from Sales): once per review, 500 characters, not editable. Hidden reviews show there as hidden.
- **Admin:** `/admin/reviews`, latest 100, hide and show again. Hidden reviews leave the page and the average.
- **"New sale"** to the creator when an order becomes paid (renewals too: every sale, per spec), with the amount paid, unless they turned it off. The switch sits on `/studio/sales`.
- **"Payouts not set up"** once, to creators whose payouts aren't ready 24 h after sign-up (not older than 14 days, so old test accounts aren't mailed). Cron job `payout-reminders`, hourly.
- **"New recipes added"**: `product_recipes.announced_at`. The weekly cron job `new-recipes` claims recipes that are published, in a published vault and not yet announced, marks them announced, then emails the vault's subscribers (open access) one email per vault with the titles. Existing rows are marked announced by the migration; saving a product keeps the mark. "At most weekly" = the job runs weekly.
- **Claim first, then send** for both jobs: a crash mid-run may skip an email but never sends one twice.
- **`/api/cron/[job]`:** GET with `Authorization: Bearer $CRON_SECRET` (compared in constant time), 404 for unknown jobs. `CRON_SECRET` is required in production (32+ characters).
- **Fix on the way:** the welcome email was sent after the creator's transfer; if the transfer had to be retried, the welcome was never sent. It now goes first.

**Files:** migration `0010_m7_reviews`; `lib/schemas/review.ts`; `lib/dal/reviews.ts`; `lib/jobs.ts` (the two cron jobs); `lib/cron.ts` (secret check); `app/api/cron/[job]/route.ts`; `app/actions/reviews.ts` (buyer); `app/studio/(app)/reviews/`; `app/admin/reviews/`; `components/reviews/`; emails in `lib/checkout.ts` and `lib/jobs.ts`.

**Tests:** unit (secret check, review input); DB (eligibility, one review per buyer, reply once and only by the owner, hidden reviews leave the page, admin only; both jobs send once and only to the right people, announced marks survive a product save; the sale email with the switch on and off); E2E (a buyer reviews after 3 opens, it shows on the product page, the creator replies, an admin hides it; cron without the secret is refused).

Part 2 built and tested automatically (2027-01-01): 438 unit/DB tests (new: cron secret and review input; reviews (eligibility, one per buyer, reply once, hiding, admin only); both jobs (once, right people, drafts and suspended creators skipped, marks kept on save); "New sale" on and off, and welcome plus "New sale" surviving a transfer retry); E2E 72/72 on both profiles (buyer reviews → product page → creator reply → admin hides; cron refuses without the secret). Screens checked at 375 px.

**Before deploying part 2:** set `CRON_SECRET` in the server `.env` and add the two Ploi scheduler jobs (docs/DEPLOY.md §7). The deploy runs migration `0010_m7_reviews`.

**Manual run on cookdrop.app:** buy a cookbook (test card), open 3 of its recipes, rate it in `/library`: the review shows on the product page as "Verified buyer". As the creator, reply in `/studio/reviews`; check the "New sale" email arrived and that "Turn off" on `/studio/sales` stops the next one. As admin, hide the review in `/admin/reviews`. Add a recipe to a published vault with a subscriber, then run the `new-recipes` job once from the Ploi scheduler ("Run now"): the subscriber gets one email listing it; a second run sends nothing.

### Part 3: AI recipe import (decisions logged as D30)

- **Where:** a "Fill from a caption" panel at the top of the recipe editor (open on an empty draft, folded otherwise). The creator pastes a caption or transcript (up to 10,000 characters); the reel URL field below is stored as before and never fetched (spec: no scraping).
- **Model:** Claude Opus 5.6 (`claude-opus-5-6`), effort `low` (extraction, must finish in under 15 s), structured output validated with a Zod schema (`client.beta.messages.parse`), server-side refusal fallbacks (`fallbacks: "default"`). A refusal, a cut-off or schema failure, or an API error shows "Couldn't read this caption" and leaves the recipe untouched.
- **Prompt rules (spec):** never invent quantities (missing → `amount: null`, `needs_review: true`; "to taste" → null without review), keep the creator's wording in steps, "a cup" → 1 cup, timers from the step text. The caption is sent as data inside tags, with an instruction to ignore instructions in it.
- **Result:** the draft's fields are replaced (photo and reel URL kept; a confirm asks first when the draft has content), then the normal autosave stores it. Ingredients that need review are outlined in amber with "Check the amount" until an amount is entered. Everything is clamped to the recipe schema before it reaches the editor.
- **Limits and log:** 50 imports per creator per day; each is logged in `ai_imports` (spec: caption, reel URL, result, status `pending`/`done`/`failed`). Creators only; no buyer data is ever sent.
- **Without `ANTHROPIC_API_KEY`** (local dev, E2E, or before it's set on the server) the panel says import isn't available; nothing else changes.

**Files:** migration `0011_m7_ai_imports`; `lib/recipes/ai-draft.ts` (output schema, clean-up; pure); `lib/ai/recipe-import.ts` (the API call); `lib/dal/ai-imports.ts`; `importRecipeAction` in `app/studio/actions.ts`; `app/studio/(app)/recipes/[id]/import-panel.tsx`; amber rows in `ingredients-field.tsx`.

**Tests:** unit (clean-up: clamping, bad diets, review flags, empty results); DB with the API mocked (log written done/failed, 50 per day, other creators' limits separate, no call without a key); E2E (panel shows "not available" without a key). The real call is checked by hand (acceptance: under 15 s, missing amounts flagged).

Part 3 built and tested automatically (2027-01-02): 447 unit/DB tests (new: the schema sent to the API, the clean-up; the import action with the API mocked: log done/failed, input checks, 50 per day per creator); E2E 74/74 on both profiles. Not yet run against the real API (no key here).

**Deferred by the user (2027-01-02):** the API key and the retention check wait until later; part 3 can deploy without them (the panel says import isn't set up). **When picking it up:** create an API key in the Claude Console (the organization must allow 30-day data retention, which Claude Opus 5.6 needs) and add `ANTHROPIC_API_KEY=` to the server `.env`. The deploy runs migration `0011_m7_ai_imports`. Without the key the app runs and the panel says import isn't set up.

**Manual run on cookdrop.app (spec acceptance):** in a new recipe, paste a real reel caption with one ingredient missing its amount ("olive oil, salt to taste, 200 g feta"), tap "Fill the recipe": the fields fill in under 15 seconds, the ingredient without an amount is outlined in amber ("salt to taste" is not), steps keep the creator's wording, and the draft autosaves. Typing an amount removes the amber. The import appears in `ai_imports` with status `done`.

## M6 Refunds, disputes, legal and launch readiness (built; manual acceptance pending)

**Goal:** an admin can refund an order from `/admin`. Refunds and disputes, whether started here or in the Stripe Dashboard, take the creator's share back in proportion, and return it when a dispute is won. Access ends when a refund or a lost dispute is confirmed. The legal pages, data export and the "report this content" queue are in place before real money.

Already done earlier: the withdrawal-waiver checkbox (M4, D23), the Customer Portal (M4, D24), account deletion (D21). Canceling in the portal already keeps access until the period ends (`customer.subscription.*` → entitlement, D24), so M6 only adds a test for it.

Built in two parts. **Part 1 (money):** refunds, reversals, disputes, admin panel. **Part 2 (legal and privacy):** legal pages, footer links, data export, content reports, cookie decision, backup restore test.

### Decisions for part 1 (logged as D26 in DECISIONS.md)

- **One rule for the creator's share, worked out from Stripe each time:** share now = `creator_amount − round(creator_amount × taken ÷ amount_total)`, where taken = refunded + money held by an open or lost dispute. It's a pure function next to `calculateSplit()`. `charge.refunded`, `charge.dispute.created` and `charge.dispute.closed` all run the same `settleCharge(chargeId)`: re-read the charge and its dispute, write the order's refunded amount and status, then move money until the creator holds exactly their share. A reversal if they hold too much (partial or full refund, dispute opened); a new transfer if they hold too little (dispute won). What the creator holds is read from the order's transfers (`transfer_group = order_<id>`), so repeats and out-of-order events are harmless. Idempotency keys include the amount before the change.
- **Dispute money held** comes from the dispute's balance transactions, not a list of statuses. Inquiries (`warning_*`) take no money, so they mark the order `disputed` but reverse nothing.
- **Order status from the charge:** `dispute_lost` > `disputed` (dispute open) > `refunded` (all of it) > `partially_refunded` > `paid`. A won dispute returns the order to `paid` or `partially_refunded`.
- **Access ends on a full refund or a lost dispute,** only if that order is what gave the access (`entitlements.source_order_id`), so an old order can't lock out a newer purchase. A subscription whose access ends this way is also canceled, so it doesn't charge again.
- **Refunds are requested by an admin in `/admin`, but applied only by the webhook** (money comes only from webhooks). The button calls `refunds.create` on the order's charge with idempotency key `refund_<order>_<refunded so far>_<amount>`, so a double click refunds once. Full or partial (amount in the currency, at most what's left). The spec's refund policy (14 days, fewer than 3 recipes opened) is shown as a hint, not enforced.
- **Platform bears Stripe's fees on refunds and the dispute fee** (Stripe doesn't return the processing fee; `losses_collector: application`). The creator only gives back their share.
- **Admin is a role set only in SQL** (spec). `/admin` pages and actions answer 404 to everyone else. Basics only: revenue totals (which also reconcile with Stripe), orders with search and refund, creators with suspend/reactivate and fee. Reviews arrive with M7.
- **Admins are emailed when a dispute opens** (spec: "alert admin"), to every user with the admin role. No new setting.

### Files (part 1)

- **DB:** migration `0007_m6_refunds`: `orders.creator_amount_reversed` (what was taken back from the creator, for reports) and a unique index on `orders.stripe_charge_id` (the webhook finds orders by charge).
- **Pure:** `lib/stripe/split.ts` gains `creatorShareAfter()` and `orderStatusAfter()`.
- **Stripe:** `lib/stripe/refunds.ts`: read a charge's refund and dispute state, move the creator's share (reverse or top up), create a refund.
- **Logic:** `lib/refunds.ts`: `settleCharge()` and the dispute alert email. The webhook route adds the three charge events.
- **DAL:** `lib/dal/orders.ts` (order by charge, write refund state and end access, save the reversed amount); `lib/dal/admin.ts` (revenue, orders, one order with the refund-policy facts, creators, admin emails); `requireAdmin()` in `lib/dal/viewer.ts`.
- **Pages:** `/admin` (totals per currency, open disputes), `/admin/orders` (status filter, search by email or any id), `/admin/orders/[id]` (details and the refund form), `/admin/creators` (suspend/reactivate, fee).
- **Docs:** `docs/DEPLOY.md`: add the three events to the snapshot destination.

### Tests (part 1)

- **Unit:** share after refunds and disputes (partial, full, rounding, zero total, held more than total), status order.
- **DB (webhook, Stripe mocked):** partial refund reverses proportionally; a second partial refund reverses only the difference; a full refund revokes access and cancels a subscription; replaying the event moves no money; a dispute reverses and a won dispute tops up; a lost dispute revokes; an old order's refund doesn't revoke a newer purchase; portal cancellation keeps access until the period end.
- **DB (admin):** every admin function refuses non-admins; refund amount limits.
- **E2E:** an admin opens an order and sees the refund form; a buyer or creator gets 404 on `/admin`.
- **Manual (cookdrop.app):** full and partial refund from `/admin` with a test card; dispute with card `4000 0000 0000 0259`, then win one (evidence `winning_evidence`) and lose one (`losing_evidence`); compare `/admin` totals with the Stripe Dashboard.

### Acceptance (from spec)

- [ ] A full refund reverses the creator's transfer and removes access; a partial refund reverses proportionally
- [ ] A test dispute reverses the transfer; winning it re-sends it
- [ ] Canceling in the Customer Portal ends access at the period end
- [ ] Stripe Dashboard totals reconcile with the orders table for all test payments

Part 1 built and tested automatically (2027-01-01): 359 unit/DB tests (13 webhook refund/dispute tests, 5 on moving the share with a fake Stripe, 23 admin DAL and input tests, plus early refund and portal cancel in the checkout tests); E2E 29/29 on both profiles. Not yet run against Stripe: the `.env.local` sandbox has no connected account, so reversals and the top-up after a won dispute are first exercised in the manual run on cookdrop.app (below).

**Before deploying part 1:** add `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` to the snapshot destination (DEPLOY § 6; the secret stays). Make yourself admin on the server: `update "user" set role = 'admin' where email = '<your email>';` (psql, as in the M4 checks).

**Manual run on cookdrop.app:** buy a cookbook (card `4242…`), refund €5 from `/admin`: order "Partly refunded", the transfer in Stripe shows a reversal of the same share, access stays. Refund the rest: "Refunded", access gone. Buy with `4000 0000 0000 0259` (dispute): order "Disputed", admin email, transfer reversed. In Stripe, answer the dispute with evidence text `winning_evidence`: order back to "Paid", a second transfer to the creator. Repeat with `losing_evidence`: "Dispute lost", access gone. Then compare `/admin` "Kept by the platform" with the Stripe balance.

### Part 2: legal and privacy (built 2027-01-01, D27)

- **Legal pages** `/legal/[page]` (imprint, privacy, terms, creator terms), static, texts in messages, details in `LEGAL` (`lib/config.ts`), draft notice until filled. Footer links everywhere; terms linked under the buy button and at onboarding.
- **Report this content** on storefronts, product and preview pages → `/report` (DSA notice, receipt email, 5/hour per IP) → `/admin/reports` queue. Migration `0008_m6_reports`.
- **Download my data** on `/account` (`/account/export`, JSON).
- **No cookie banner** (nothing non-essential is stored); analytics stay cookieless.
- **Backup restore test** written out in `docs/DEPLOY.md` § 6 (you run it on the server).
- **Fixed on the way:** the product page's footer sat under the buy bar on phones (the bar is 142 px there); the bottom space now clears it.
- **Tests:** unit (report paths and validation), DB (reports queue and admin-only, data export scope), E2E (footer legal links, report → admin closes it, data download).

**Needed from you:** fill `LEGAL` (name, address, phone, VAT ID) and have the lawyer review the four texts and the no-banner decision; run the restore test once (DEPLOY § 6).

## M5 The vault (built; manual acceptance pending)

**Goal:** a buyer opens a bought recipe on their phone, sets servings and Metric/US, adds it to one shopping list that syncs across devices, and cooks from a full-screen step view that keeps the screen on and runs timers. They can find any recipe they own by search and filters, and heart favourites.

### Decisions for this milestone (logged as D25 in DECISIONS.md)

- **Pure recipe math** in `lib/recipes`: `scale.ts` (factor, display rounding per spec), `units.ts` (Metric ↔ US, volume↔volume and weight↔weight only; spoons, pinches and pieces stay), `shopping.ts` (normalised names, merging compatible units, aisle by keyword), `step-ingredients.ts` (which ingredients a step mentions, for cook mode). No DB, no React.
- **Display system:** a recipe opens in the system it's written in; the toggle converts only what belongs to the other system. Servings and system are remembered per recipe in local storage (spec); the shopping list uses the last system chosen.
- **The server never trusts ingredients from the browser:** "Add to shopping list" sends the recipe id, servings and system; the server checks access, re-reads the recipe, scales and merges.
- **Shopping list on the server** (`shopping_list_items`, as spec). Adding merges into unchecked items with the same name and a compatible unit (200 g + 0.5 kg flour = 700 g); identical units stay as written (2 tbsp + 1 tbsp = 3 tbsp). Aisles are computed when shown, not stored. Share copies plain text.
- **Recipe opens:** one row per buyer and recipe with first and last open (instead of a row per view), written after the response with `after()`. First open serves the M6 refund rule ("fewer than 3 recipes opened"), last open gives "Recently cooked", counting buyers gives M7's top recipes. The creator viewing their own recipe isn't counted.
- **Search:** Postgres full-text search over title, ingredient items and tags (`simple` dictionary so any language works), the vector built in the query because the scope is one buyer's recipes; prefix matching so results update while typing. One DAL function `searchRecipes(userId, filters)` always limited to what the buyer can open, used by `/search` (everything owned) and `/library/[productId]` (one cookbook). Filters and query live in the URL (debounced 200 ms, shareable, server-rendered).
- **Cook mode** `/r/[id]/cook`: a client screen, one step per view, swipe or buttons, "3 of 9", text ≥ 22 px, the step's ingredients at the chosen scale above it. Screen Wake Lock, re-acquired when the tab returns, with a message where unsupported. Timers keep an end time (so they survive a locked phone), several at once in a bar, vibration plus a short generated tone when done.
- **Buyer bottom nav** (spec): Library, Search, Shopping list, Account, fixed at the bottom on phones (safe area), in the header from 768 px.
- **Later, not M5:** offline recipes (M8 service worker), dark mode for buyer pages and cook mode (M8 polish), PDF (M8).

### Files

- **DB:** migration `0006_m5_vault`: `shopping_list_items`, `favorites`, `recipe_opens` (buyer + recipe, first/last opened). All cascade with the user; deletion (D21) needs no change.
- **Pure:** `lib/recipes/scale.ts`, `units.ts`, `shopping.ts`, `step-ingredients.ts`.
- **DAL:** `lib/dal/library.ts` gains one `canOpen` rule, `searchRecipes`, favourites, recently opened, `recordOpen`; `lib/dal/shopping-list.ts`.
- **Actions:** `app/actions/vault.ts` (toggle favourite, add to list, toggle item, clear checked).
- **Pages:** `/r/[id]` (scaler, units, ingredient checkboxes, add to list, heart, Start cooking), `/r/[id]/cook`, `/shopping-list`, `/search`, `/library` adds "Recently cooked" and "Favourites", `/library/[productId]` adds search, filter chips and sort.
- **Components:** `components/recipe/recipe-view.tsx` split into parts shared by the preview and the vault; `components/vault/` (vault recipe, stepper and unit toggle, cook mode with timers, shopping list, search, grids); `app/library/buyer-nav.tsx`.

### Tests

- **Unit (≥ 30 cases, acceptance):** scaling and rounding (fractions for cups and spoons, whole grams above 10 g, one decimal below, pieces to the nearest ½, null amounts), unit conversion both ways and the never-weight↔volume rule, merging (the spec's flour example, incompatible units stay separate), aisles, step ingredients.
- **DB:** search only returns recipes the buyer can open (other buyer, lapsed subscription, unpublished); adding to the list checks access and merges; favourites and opens need access; owner opens aren't recorded.
- **E2E (both profiles):** the timed path from the storefront link to cook mode of a bought recipe in under 2 minutes; scaler changes amounts and survives a reload; add to list → shopping list → check off → clear checked; search finds a recipe by an ingredient.
- **Manual:** cook mode keeps the screen on in iPhone Safari and Android Chrome (acceptance).

### Acceptance (from spec)

- [x] Unit tests cover scaling, rounding, unit conversion and list merging (at least 30 cases): 62 in `tests/unit/vault-math.test.ts`
- [ ] Cook mode keeps the screen on in iPhone Safari and Android Chrome (manual, on real phones)
- [x] A buyer can go from the bio link to cook mode of a bought recipe in under 2 minutes (timed end-to-end test path): `tests/e2e/vault.spec.ts`, about 6 s

Built and tested automatically (2027-01-01): 296 unit/DB tests (16 new DB tests on search scope, list merging and locking, favourites, opens); E2E 27/27 on Desktop Chrome and 27/27 on the iPhone profile (WebKit).

**Manual check on cookdrop.app after deploy:** open a bought recipe on an iPhone and an Android phone, tap "Start cooking" and leave it for longer than the auto-lock time: the screen must stay on. Start a timer, lock the phone, unlock after it ends: it shows "Done!".

## M4 Checkout, tax, transfers and access (built; manual acceptance pending)

**Goal:** a viewer taps "Get the cookbook" on a link from a reel, pays with Stripe Checkout (VAT included), and is reading the cookbook a few seconds later. The creator's share reaches their Stripe account, and nothing is created twice when Stripe repeats an event.

Built in two parts. **Part 1:** one-off cookbooks, everything below (D23). **Part 2:** vault subscriptions (D24), see "Part 2" below.

### Decisions for this milestone (logged as D23 in DECISIONS.md)

- **Inline prices:** each Checkout Session carries `price_data` (amount, `tax_behavior: 'inclusive'`, `product_data` with the tax code and our ids). No Stripe Product/Price sync, nothing to archive when a price changes; `products.stripe_product_id`/`stripe_price_id` are dropped. Changes the spec's "Products and prices" row.
- **Tax:** Stripe Tax, platform liable (`liability: self`), invoices issued by the platform (`issuer: self`). Tax code in one constant, `TAX_CODE` (standard-rate electronically supplied services until the tax advisor confirms).
- **Money split:** one pure `calculateSplit()` (`lib/stripe/split.ts`), exactly the spec's math; the creator amount never goes below 0.
- **Webhook** `/api/stripe/webhook` (snapshot events, own signing secret): `checkout.session.completed`, `…async_payment_succeeded`, `…async_payment_failed`. Every event is logged in `stripe_events` and skipped once processed (D11). The handler re-reads the session from Stripe (charge, fee, tax, invoice), so order and repeats don't matter. The order and access are written in one transaction keyed by the session id; the transfer follows with idempotency key `transfer_<order id>`. If the transfer fails the event returns 500 and Stripe retries; the buyer's access never waits for it.
- **Buyers:** no account needed to pay. The webhook finds the user by the email entered in Checkout, or creates one (not yet email-verified). Signed-in buyers go to Checkout with their email filled in.
- **Success page sign-in (spec: automatic):** one tap on "Open my cookbook" (a POST, so link previewers can't use it). Only for an account this purchase created, still unverified, within 60 minutes, once (`signin_used_at`). Better Auth deletes those sessions as soon as the email's owner logs in by magic link, so paying with someone else's email can't take over their account. Everyone else gets the emailed link.
- **Welcome email** is a magic link ("You're in! Open your cookbook") plus the receipt link, sent through the same token code as login.
- **Withdrawal waiver** (moved here from M6): a required checkbox above the buy button; its time goes into session metadata and `orders.withdrawal_waiver_at`.
- **Access:** an `active` entitlement on any product that contains the recipe, or owning it. Buyers keep access when a cookbook is archived.
- **Orders outlive accounts:** `buyer_id`, `product_id` and `creator_id` become null when those are deleted; orders keep Stripe ids and amounts only (no email), for the books.
- **Creators can't buy their own cookbook;** checkout refuses unless the creator's payouts are `ready`.

### Files

- **DB:** migration `0004_m4_orders`: enums `order_status` (with `pending`, `failed`), `entitlement_status`; tables `orders`, `entitlements`, `stripe_events`; drop the two Stripe columns on `products`.
- **Stripe:** `lib/stripe/split.ts`, `lib/stripe/checkout.ts` (create session, read a completed session, transfer).
- **DAL:** `lib/dal/orders.ts` (buyable product, fulfil, fail, success-page lookup, one-time sign-in claim), `lib/dal/library.ts` (owned products, recipe access).
- **Flow:** `lib/checkout.ts` (fulfil an event: Stripe → DB → transfer → email); `app/api/stripe/webhook/route.ts`; `app/actions/checkout.ts` (start checkout, sign in after checkout); a server-only Better Auth endpoint for that sign-in.
- **Pages:** buy bar with waiver on the product page (owners see "Open in your library"); `/checkout/success`; `/library`, `/library/[productId]`; `/r/[recipeId]` (full recipe for buyers, M5 adds scaler and cook mode).
- **Config/env:** `STRIPE_WEBHOOK_SECRET`; CSP `form-action` adds `checkout.stripe.com`.

### Tests

- **Unit:** `calculateSplit()` (spec example, rounding, 0 and 100 % discount, zero tax, fee above net).
- **DB/route (Stripe mocked):** bad signature; a paid session makes one order, one entitlement and one transfer call, also when the event repeats or two events race; a pending (SEPA) session gives no access until `async_payment_succeeded`; a failed one is marked failed; a buyer is found by email or created unverified; sign-in claim works once, only within 60 minutes, only for new unverified accounts; recipe access matrix (buyer, other buyer, anonymous, owner).
- **E2E (both profiles):** waiver required before buying; success page → "Open my cookbook" → library → full recipe; owner of a cookbook sees "Open in your library"; another user can't open the recipe.
- **Manual with the Stripe sandbox:** the acceptance list below.

### Acceptance (from spec; part 2 items marked)

- [ ] A test purchase from Germany and one from France each charge the right VAT, and the transfer equals `creator_amount` to the cent
- [ ] Replaying the same webhook event creates no duplicate order or transfer
- [ ] A SEPA test payment unlocks access only after it succeeds
- [ ] A subscription renews with a test clock and creates a second order and transfer
- [ ] A buyer who already owns a product sees "Open in your library"

Part 1 built and tested automatically (2026-12-31): 209 unit/DB tests, 38 E2E. The exact Checkout call was accepted by the CookDrop sandbox. The items above need one manual run with Stripe test cards after the three setup steps below.

### Part 2: vault subscriptions (built 2026-12-31, D24)

- **Checkout:** the same buy bar for subscriptions, with "Renews automatically at €5 / month. Cancel anytime from your account." under the button.
- **Webhook:** `invoice.paid` → one order and transfer per period; `checkout.session.completed` links the first invoice to its session (success page and sign-in as for cookbooks); `invoice.payment_failed` → past due plus one email per invoice (a failed first payment fails the order); `customer.subscription.updated/deleted` → status and period end copied from Stripe.
- **Access:** the spec's rule: active or past due, and inside the paid period.
- **Account:** a Subscriptions section with "Manage subscription" → Stripe Customer Portal (update card, cancel at period end, invoices). Deleting an account cancels its subscriptions, and a creator's subscribers'.
- **Files:** migration `0005_m4_subscriptions`; `lib/stripe/subscriptions.ts` (read invoice/subscription, cancel, portal); `lib/checkout.ts` (`fulfilInvoice`, `failInvoice`, `syncSubscription`); `lib/dal/orders.ts` (order key per invoice, status sync); `lib/dal/library.ts` (the one access rule, subscriptions list); `app/account/manage-subscription.tsx`.
- **Tests:** 8 DB tests on subscriptions (first invoice, invoice before session, renewal for the same buyer after an email change, retries then cancel, period over, revoked stays revoked, failed first bank payment, one-off invoices ignored), re-buying after revoke, 2 on deletion; E2E: subscriber → vault → account → Manage, and renewal terms on the product page. Stripe calls checked against the sandbox with a test clock.
- **Also fixed:** the success page read the clock while prerendering (the sign-in window is now computed by Postgres); the library header overflowed at 390 px (Log out now only on the account page).

Built and tested automatically: 219 unit/DB tests; E2E 21/21 on Desktop Chrome and 21/21 at the iPhone 14 viewport in Chromium. WebKit (the iPhone profile) failed on this machine during the run, also on the unchanged code, because the display was asleep: rerun `npx playwright test --project=iphone` with the screen on.

### Needed from you before the manual run

1. Stripe sandbox → Tax: head office address, and registrations for Germany and France (test mode is fine). On 2026-12-31 the sandbox the `.env.local` key belongs to (CookDrop) still showed no head office and no registrations: VAT came out as 0.
2. Stripe sandbox → Event destinations: a destination for **your account**, snapshot payload, URL `https://cookdrop.app/api/stripe/webhook`, with these 7 events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`. Its signing secret goes in the server `.env` as `STRIPE_WEBHOOK_SECRET`.
3. Stripe sandbox → Payment methods: turn on SEPA Direct Debit (and any others you want buyers to see).
4. Stripe sandbox → Billing → Customer portal: save a configuration (update card, cancel at period end, invoices). Billing → failed payments: after all retries, cancel the subscription (docs/DEPLOY.md steps 9–10).

## M3 Stripe Connect onboarding (built; manual acceptance pending)


**Goal:** a creator connects payouts through Stripe-hosted onboarding (Accounts v2, recipient configuration), the studio always shows where they stand, and products can only go live once Stripe can send them transfers.

### Decisions for this milestone (logged as D14 in DECISIONS.md)

- **SDK:** `stripe` 23.2.0, API version `2026-11-18.endive`. Every call below was checked against the SDK types and Stripe docs.
- **One status column instead of a flag:** `creators.payout_status` = `none | action_required | in_review | ready | rejected` replaces `payouts_ready` (D10). It's derived in one pure function from the account: `ready` when the `stripe_transfers` capability is `active`; `rejected` when rejected or unsupported; `action_required` when a requirement awaits the creator and is currently or past due; otherwise `in_review`. Pages read the column, so the studio never waits on Stripe.
- **Status sync:** on return from onboarding, on a "Check again" button, and from Accounts v2 thin events at `/api/stripe/connect-webhook`. Each sync re-fetches the account, so repeated or out-of-order events are harmless (no event log needed for this endpoint).
- **Links:** onboarding uses v2 account links (`account_onboarding`, `configurations: ['recipient']`). The Express Dashboard opens through a v2 account link with `use_case: 'account_dashboard'` (docs: the v1 login link isn't the v2 way). Links are made on demand and never stored. `refresh_url` is a route that makes a fresh link and redirects.
- **Countries:** EU/EEA and UK only (spec), chosen before the account is created because Stripe needs it up front. One constant.
- **No duplicate accounts:** creation uses the idempotency key `account_<creator id>`, and the DB only saves an account id if none is set.
- **Publishing needs `ready`.** If payouts later stop being ready, live products stay visible; checkout in M4 refuses to sell until they're fixed.
- **Test mode is enforced in code:** the env check rejects any Stripe key that isn't a test key. Going live means changing that line deliberately (go-live checklist).
- **CSP:** `form-action` allows `connect.stripe.com`, so the redirect to Stripe works even before JavaScript loads.

### Files

- **DB:** migration `0002_m3_payouts` (enum `payout_status`, drop `payouts_ready`).
- **Stripe (`lib/stripe`):** `client.ts` (lazy, server-only), `connect.ts` (create account, onboarding and dashboard links, fetch status), `payout-status.ts` (pure `payoutStatus(account)`).
- **DAL:** `lib/dal/payouts.ts` (read state, save account id once, set status by account id); `products.ts` blocks publishing unless `ready`.
- **Studio:** `/studio/payouts` page (country select, Set up / Finish setup / Check again / Payouts ready / Open Stripe dashboard), its actions, `refresh` and `return` routes; setup card on the studio home; the product editor links to payouts when publishing is blocked.
- **API:** `app/api/stripe/connect-webhook/route.ts`.
- **Config/env:** `PAYOUT_COUNTRIES`, `STRIPE_SECRET_KEY` (test keys only), `STRIPE_CONNECT_WEBHOOK_SECRET` (required in production).

### Tests

- **Unit:** `payoutStatus()` for every state; the env check refuses live keys.
- **DB:** publishing blocked until `ready`; the account id is saved only once; status updates by account id.
- **Route:** the connect webhook rejects bad signatures, and a signed event updates the creator (Stripe calls mocked).
- **E2E (both profiles):** the payouts page in each state; publishing is blocked with a link to payouts and works once ready.
- **Manual with a Stripe test account:** full hosted onboarding with test data shows "Payouts ready"; abandoning shows "Finish setup" and resuming works; the Express Dashboard opens.

### Acceptance (from spec)

- [ ] A test creator completes onboarding with Stripe test data and the studio shows "Payouts ready"
- [ ] Abandoning onboarding shows "Finish setup" and resuming works
- [ ] Express Dashboard link opens for an onboarded creator

Built and tested automatically (152 unit/DB tests, 26 E2E × 3 runs). The three items above need one manual run with the Cookdrop Stripe test account (`STRIPE_SECRET_KEY` in `.env.local`, platform set up as in `docs/DEPLOY.md` section 8).

## Next: from an Instagram reel to a purchase (D22)

**Use case:** a creator publishes a cookbook, posts a reel, and shares a link (bio, story sticker, DM) that takes viewers to the cookbook or the exact recipe, where they buy.

1. [x] **Share tools (2026-12-31):** Copy/Share buttons for the storefront, each published product and each recipe in a live product; locked-recipe teaser pages at `/@handle/cookbook/r/recipe`; studio hint for published recipes not yet in a live cookbook.
2. [~] **M4 checkout** (parts 1 and 2 built 2026-12-31, manual Stripe run pending): "Get the cookbook" opens Stripe Checkout (email only, Stripe Tax, withdrawal waiver moved here from M6); webhook → order, transfer, access; success page signs the buyer in; owners see "Open in your library".
3. [ ] **Attribution:** `?ref=` on product and recipe links is stored on the order; the studio shows sales per link.
4. [ ] **Manual:** checkout and magic link inside the Instagram in-app browser on a real iPhone.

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
- **Storage:** `lib/storage.ts` (S3 put/delete/public URL), `lib/images.ts` (sharp pipeline), `scripts/storage-setup.mts` (create bucket, public read).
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

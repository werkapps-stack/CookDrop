# Cookdrop.app — Implementation Spec for Claude

Dec 5, 2026 · @Abdelhak

## The final product

We are building **Cookdrop** (domain cookdrop.app; keep the name in one config constant): a mobile-first web app where food creators sell their recipes to their Instagram and TikTok followers. Every creator gets a storefront at `cookdrop.app/@handle` for their link in bio. Buyers pay with Stripe and unlock a recipe vault that is far better than a PDF. The platform is the seller of record: it collects VAT, takes a fee on every sale and pays creators automatically through Stripe Connect.

**Who uses it**

| Role | What they want | What they get |
| --- | --- | --- |
| Creator | Earn from recipes without tech work | A storefront, a recipe editor with AI import, products, discount codes, sales stats, automatic payouts |
| Buyer | Cook a creator's recipes easily | One-tap checkout, a personal vault with search, servings scaler, unit conversion, shopping list, cook mode, PDF |
| Admin (us) | Run the business | Creator approval, fee settings per creator, platform revenue view, refunds, content moderation |

**The finished experience, end to end**

1. **A follower sees a reel.** The creator says "cookbook in my bio". The follower taps the link and lands on `cookdrop.app/@marie.cooks` inside the Instagram in-app browser.
2. **The storefront sells.** A full-bleed cover photo, the creator's name and bio, social links and product cards: "High-Protein Dinners — 35 recipes — €19" and "Marie's Kitchen Club — new recipes every week — €6.99/month". Each product page shows 3 free preview recipes, the full recipe list with photos (locked), reviews and a big "Get the cookbook" button.
3. **Checkout takes 20 seconds.** Stripe Checkout opens with Apple Pay, Google Pay, card, PayPal and local methods like Klarna, SEPA and iDEAL as available. The buyer enters only an email. Tax is calculated by Stripe Tax. A launch code like `MARIE20` applies at checkout.
4. **The vault opens immediately.** The success page says "You're in", logs the buyer in automatically, and shows the cookbook. An email with a magic login link and receipt arrives at the same time.
5. **Cooking is a joy on a phone.** Recipes are searchable and filterable (time, tags, diet). Each recipe scales servings, switches metric/US units, adds ingredients to a combined shopping list, and opens cook mode: one step per screen, large text, the screen stays awake, timers start from the step. A "Watch the reel" button links back to the creator's video. A PDF of the whole cookbook downloads in one tap.
6. **It feels like an app.** The buyer can add Cookdrop to their home screen (PWA). Their library shows every cookbook from every creator they've bought.
7. **The creator runs everything from a phone.** They sign up, connect payouts through Stripe's hosted onboarding, paste a reel caption or link and get an AI-drafted recipe to review, bundle recipes into a cookbook or subscription, set the price, create discount codes and see sales live.
8. **Money moves on its own.** After each sale, the platform keeps the VAT and its fee and transfers the creator's share to their Stripe account. Stripe pays them out to their bank on its schedule. Refunds take the creator's share back automatically.

**What "done" looks like**

A new creator can go from sign-up to a live, paid storefront in under 30 minutes without our help. A buyer can go from tapping a bio link to cooking recipe one in under 2 minutes. Both work flawlessly on an iPhone inside the Instagram in-app browser, which is where most traffic comes from.

## Instructions for Claude

Build the app milestone by milestone, in the order of the Build milestones section, and do not start a milestone until the previous one passes its acceptance checks. This spec is the source of truth; when it is silent, choose the simplest option that fits the final product and write the decision in `DECISIONS.md`.

**How to work**

1. Read this whole spec once before writing code.
2. Start each milestone by writing a short plan in `PLAN.md`: files to create, migrations, tests.
3. Build in small commits with clear messages. Keep the app runnable after every commit.
4. Use Stripe **test mode** only. Never put live keys in code, commits or logs.
5. After each milestone, run lint, type check, unit tests and the end-to-end tests, then tick its checklist.
6. If something in this spec is impossible or wrong (an API changed, a library is deprecated), stop, explain the problem in `DECISIONS.md`, propose a fix and continue with the fix.

**Conventions**

- TypeScript strict mode everywhere. No `any` without a comment explaining why.
- Server Components by default; Client Components only for interactivity.
- All database access on the server. Never expose the Supabase service role key to the browser.
- Validate every input with Zod, on the server, even if the client validated it.
- Money is stored as integers in the smallest unit (cents) plus an ISO currency code. Never floats.
- Dates in UTC in the database; display in the viewer's local time.
- All user-facing text in one `messages/en.json` file, ready for German later (`messages/de.json`).
- Every page must work at 375 px wide first, then scale up.

**Definition of done for any feature**

- Works on iPhone Safari, the Instagram in-app browser, Android Chrome and desktop Chrome
- Has loading, empty and error states
- Covered by at least one test (unit or end-to-end)
- Accessible: labelled inputs, keyboard usable, contrast AA, focus visible
- No console errors, no TypeScript errors, no lint warnings

## User journeys

Four journeys make up the product. The checkout webhook is the most important step: no order or vault access may be created anywhere else, including the success page.

&#91;embedded content: user journeys · 4 flows, 16 steps\]

**Edge cases each journey must handle**

- **Onboarding:** the creator closes Stripe onboarding halfway. They see "Finish payout setup" on the dashboard; products cannot be published until Stripe reports `charges_enabled` and `payouts_enabled`.
- **Purchase:** the buyer pays but the webhook is slow. The success page polls for the order for up to 30 seconds, then shows "Payment received, we're unlocking your cookbook" and relies on the email.
- **Purchase:** the buyer already owns the product. The buy button becomes "Open in your library".
- **Vault:** the buyer opens the magic link on another device. It must still work; links expire after 24 hours and a new one can be requested from the login page.
- **Subscription:** a renewal payment fails. Access stays for Stripe's retry period, then ends when the subscription is canceled; the buyer gets an email with an update-payment link.
- **Refund or dispute:** access is removed when the refund or a lost dispute is confirmed by webhook.

## Tech stack and project structure

Use the latest stable version of each tool below at the time you start, and pin exact versions in `package.json`.

**Stack**

| Area | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | Server Components, Server Actions, Route Handlers |
| Styling | Tailwind CSS + shadcn/ui | Components copied into `components/ui` |
| Database, auth, storage | Supabase | Postgres with RLS, magic-link auth, image storage |
| Payments | Stripe: Checkout, Connect, Billing, Tax | Official `stripe` Node SDK, test mode only |
| AI recipe import | Anthropic API (Claude) | Structured JSON output validated with Zod |
| Email | Resend + React Email | Transactional only |
| PDF | `@react-pdf/renderer` | Generated on the server, cached in storage |
| PWA | Web app manifest + service worker | Installable, offline for saved recipes |
| Forms and validation | React Hook Form + Zod | Same Zod schema on client and server |
| i18n | next-intl | English first, German second |
| Analytics | PostHog (EU cloud) | Cookieless until consent |
| Errors | Sentry | Source maps uploaded on deploy |
| Tests | Vitest (unit), Playwright (end-to-end) | Run in CI on every push |
| Hosting | Vercel (EU region) + Supabase (EU region) | Keep data in the EU |

**Folder structure**

```
/app
  /(marketing)          landing page, pricing, legal pages
  /c/[handle]           creator storefront (public URL /@handle, rewritten in next.config)
  /c/[handle]/[product] product page (public URL /@handle/product-slug)
  /(buyer)/library      buyer library
  /(buyer)/r/[recipeId] recipe view + cook mode
  /(creator)/studio     creator dashboard and editors
  /(admin)/admin        admin panel
  /auth                 login, callback
  /checkout/success     post-payment page
  /api/stripe/webhook   Stripe webhook route handler
  /api/pdf/[productId]  PDF download
/components/ui          shadcn components
/components/recipe      recipe card, scaler, ingredient list, cook mode
/lib/stripe             client, checkout, connect, webhook handlers
/lib/supabase           server and browser clients, typed queries
/lib/recipes            scaling, unit conversion, shopping list merge
/lib/ai                 recipe import prompt + schema
/lib/email              React Email templates + send helpers
/supabase/migrations    SQL migrations
/supabase/seed.sql      demo creator, recipes, products
/tests/unit             Vitest
/tests/e2e              Playwright
/messages               en.json, de.json
```

**Environment variables**

| Name | Used for |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Absolute URLs in emails and Stripe redirects |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser Supabase client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin client (webhooks) |
| `STRIPE_SECRET_KEY` | Stripe API, test key `sk_test_...` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe.js where needed |
| `STRIPE_WEBHOOK_SECRET` | Platform webhook signature |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Connected-account events webhook signature |
| `PLATFORM_FEE_BPS` | Default platform fee in basis points (1000 = 10%) |
| `ANTHROPIC_API_KEY` | AI recipe import |
| `RESEND_API_KEY` | Email |
| `EMAIL_FROM` | Sender address, e.g. `Cookdrop <hello@cookdrop.app>` |
| `NEXT_PUBLIC_POSTHOG_KEY` | Analytics |
| `SENTRY_DSN` | Error tracking |

Provide `.env.example` with every name and no values. The app must fail to start with a clear message if a required variable is missing.

## Data model

All tables live in Postgres on Supabase, with row-level security switched on for every table. Write it as one migration per milestone in `/supabase/migrations`, and generate TypeScript types from the schema.

**Schema**

```sql
create extension if not exists citext;

create type user_role as enum ('buyer', 'creator', 'admin');
create type creator_status as enum ('pending', 'active', 'suspended');
create type product_type as enum ('cookbook', 'subscription');
create type product_status as enum ('draft', 'published', 'archived');
create type billing_interval as enum ('month', 'year');
create type order_status as enum ('paid', 'partially_refunded', 'refunded', 'disputed', 'dispute_lost');
create type entitlement_status as enum ('active', 'past_due', 'canceled', 'revoked');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  email citext not null unique,
  display_name text,
  role user_role not null default 'buyer',
  locale text not null default 'en',
  stripe_customer_id text unique,
  created_at timestamptz not null default now()
);

create table creators (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references profiles on delete cascade,
  handle citext not null unique check (handle ~ '^[a-z0-9._]{3,30}$'),
  display_name text not null,
  bio text check (char_length(bio) <= 300),
  avatar_path text,
  cover_path text,
  socials jsonb not null default '{}',          -- {instagram, tiktok, youtube, website}
  brand_color text default '#E4572E',
  stripe_account_id text unique,
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  fee_bps integer not null default 1000 check (fee_bps between 0 and 5000),
  status creator_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table recipes (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references creators on delete cascade,
  title text not null,
  slug text not null,
  description text,
  photo_path text,
  servings integer not null default 2 check (servings between 1 and 50),
  prep_minutes integer,
  cook_minutes integer,
  ingredients jsonb not null default '[]',      -- [{group, amount, unit, item, note}]
  steps jsonb not null default '[]',            -- [{text, timer_seconds}]
  nutrition jsonb,                              -- optional {kcal, protein_g, carbs_g, fat_g} per serving
  tags text[] not null default '{}',
  diets text[] not null default '{}',           -- vegan, vegetarian, gluten_free, ...
  reel_url text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, slug)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references creators on delete cascade,
  type product_type not null,
  title text not null,
  slug text not null,
  description text,
  cover_path text,
  price_cents integer not null check (price_cents >= 100),
  currency text not null default 'eur',
  interval billing_interval,                    -- only for subscriptions
  stripe_product_id text,
  stripe_price_id text,
  status product_status not null default 'draft',
  created_at timestamptz not null default now(),
  unique (creator_id, slug),
  check ((type = 'subscription') = (interval is not null))
);

create table product_recipes (
  product_id uuid references products on delete cascade,
  recipe_id uuid references recipes on delete cascade,
  position integer not null default 0,
  is_preview boolean not null default false,
  primary key (product_id, recipe_id)
);

create table discount_codes (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references creators on delete cascade,
  product_id uuid references products on delete cascade,  -- null = all products of the creator
  code citext not null,
  percent_off integer not null check (percent_off between 1 and 100),
  max_redemptions integer,
  expires_at timestamptz,
  stripe_coupon_id text,
  stripe_promotion_code_id text,
  active boolean not null default true,
  unique (creator_id, code)
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles,
  product_id uuid not null references products,
  creator_id uuid not null references creators,
  stripe_checkout_session_id text not null unique,
  stripe_payment_intent_id text,
  stripe_subscription_id text,
  stripe_invoice_id text,
  amount_subtotal integer not null,
  amount_discount integer not null default 0,
  amount_tax integer not null default 0,
  amount_total integer not null,
  stripe_charge_id text,
  stripe_transfer_id text,
  stripe_fee_amount integer not null default 0,   -- Stripe processing fee
  platform_fee_amount integer not null,
  creator_amount integer not null,               -- what was transferred to the creator
  amount_refunded integer not null default 0,
  signin_used_at timestamptz,                    -- one-time auto sign-in on the success page
  currency text not null,
  discount_code citext,
  status order_status not null default 'paid',
  created_at timestamptz not null default now()
);

create table entitlements (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles on delete cascade,
  product_id uuid not null references products,
  source_order_id uuid references orders,
  stripe_subscription_id text,
  status entitlement_status not null default 'active',
  current_period_end timestamptz,               -- null for one-off cookbooks
  created_at timestamptz not null default now(),
  unique (buyer_id, product_id)
);

create table shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles on delete cascade,
  recipe_id uuid references recipes on delete set null,
  item text not null,
  amount numeric,
  unit text,
  checked boolean not null default false,
  created_at timestamptz not null default now()
);

create table favorites (
  buyer_id uuid references profiles on delete cascade,
  recipe_id uuid references recipes on delete cascade,
  primary key (buyer_id, recipe_id)
);

create table recipe_opens (
  buyer_id uuid references profiles on delete cascade,
  recipe_id uuid references recipes on delete cascade,
  opened_at timestamptz not null default now()
);  -- used for the refund rule, review eligibility and top recipes

create table reviews (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references profiles on delete cascade,
  product_id uuid not null references products on delete cascade,
  rating integer not null check (rating between 1 and 5),
  body text check (char_length(body) <= 500),
  is_hidden boolean not null default false,
  creator_reply text check (char_length(creator_reply) <= 500),
  created_at timestamptz not null default now(),
  unique (buyer_id, product_id)
);

create table ai_imports (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references creators on delete cascade,
  source_text text not null,
  source_url text,
  result jsonb,
  status text not null default 'pending',     -- pending, done, failed
  created_at timestamptz not null default now()
);

create table stripe_events (
  id text primary key,                          -- Stripe event id, for idempotency
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text
);
```

**Access rule in one function**

```sql
create function has_recipe_access(p_recipe uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from product_recipes pr
    join entitlements e on e.product_id = pr.product_id
    where pr.recipe_id = p_recipe
      and e.buyer_id = auth.uid()
      and e.status in ('active', 'past_due')
      and (e.current_period_end is null or e.current_period_end > now())
  )
  or exists (
    select 1 from recipes r join creators c on c.id = r.creator_id
    where r.id = p_recipe and c.user_id = auth.uid()
  );
$$;
```

**Row-level security policies**

| Table | Who can read | Who can write |
| --- | --- | --- |
| profiles | The user themself; admins | The user themself (not `role`) |
| creators | Everyone, if `status = 'active'`; the owner always | The owner (not `fee_bps`, `status`, `stripe_*`); admins |
| recipes | Full row: owner, or `has_recipe_access(id)`. Public list fields (title, photo, times, tags) through a `public_recipe_cards` view | The owner |
| products, product\_recipes | Everyone, if published; the owner always | The owner |
| discount\_codes | The owner | The owner |
| orders | The buyer; the creator for their own products; admins | Server only (service role, from webhooks) |
| entitlements | The buyer; admins | Server only (service role, from webhooks) |
| shopping\_list\_items, favorites | The buyer | The buyer |
| reviews | Everyone, if not hidden | Buyers with an entitlement to that product; admins can hide |
| ai\_imports | The owner | Server only |
| stripe\_events | Nobody | Server only |

Preview recipes (`is_preview = true`) on a published product are readable by everyone through a `public_preview_recipes` view, so the product page can show them in full.

## Stripe integration

Cookdrop is a marketplace on Stripe Connect. The platform is the seller of record: it charges the buyer on its own account, collects VAT with Stripe Tax, keeps its fee and the tax, and transfers the creator's share to the creator's connected account. Stripe then pays creators out to their bank automatically.

**Decisions (do not change without writing to `DECISIONS.md`)**

| Topic | Decision | Reason |
| --- | --- | --- |
| Account API | Accounts v2 (`stripe.v2.core.accounts`) | Stripe's current recommendation for new platforms |
| Account setup | `dashboard: 'express'`, `fees_collector: 'application'`, `losses_collector: 'application'`, `recipient` configuration with `stripe_transfers` | Marketplace pattern: platform owns pricing and checkout, creators get the Express Dashboard |
| Onboarding | Stripe-hosted, via v2 Account Links | No KYC forms to build |
| Charge type | Separate charges and transfers | The platform is liable for VAT, so tax must stay on the platform; the exact transfer amount is only known after tax is calculated |
| Platform fee | Kept by transfer math, never with `application_fee_amount` | `application_fee_amount` does not work with separate charges and transfers |
| Tax | Stripe Tax, `automatic_tax[liability][type] = self` | EU rules make a marketplace for digital services the deemed seller |
| Prices | Tax-inclusive (`tax_behavior: 'inclusive'`) | EU consumers expect €19 to be the final price |
| Products and prices | Created on the platform account, with `metadata.product_id` and `metadata.creator_id` | Checkout runs on the platform |
| Receipts | Stripe invoices issued by the platform (`issuer: self`) | In the EU the invoice issuer must match the entity liable for tax |

**Money math for every payment**

```
net_excl_tax     = amount_total - amount_tax
platform_fee     = round(net_excl_tax * creator.fee_bps / 10000)
stripe_fee       = balance_transaction.fee of the charge
creator_amount   = net_excl_tax - platform_fee - stripe_fee
platform keeps   = amount_tax (to remit) + platform_fee
```

Example: a €19.00 cookbook bought in Germany at a 19% rate has €3.03 tax, so net is €15.97. A 10% fee is €1.60; with a Stripe fee of about €0.50, the creator receives about €13.87. Put this logic in one pure function `calculateSplit()` in `/lib/stripe/split.ts` with unit tests for rounding, 0% and 100% discounts, and zero-tax countries.

**1. Creator onboarding**

1. When a creator taps "Set up payouts", create a connected account if they have none:

```ts
const account = await stripe.v2.core.accounts.create({
  display_name: creator.display_name,
  contact_email: profile.email,
  dashboard: 'express',
  defaults: {
    responsibilities: { fees_collector: 'application', losses_collector: 'application' },
  },
  identity: { country: creatorCountry, entity_type: 'individual' },
  configuration: {
    recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
  },
  metadata: { creator_id: creator.id },
});
```

2. Save `account.id` to `creators.stripe_account_id`, then create an onboarding link and redirect:

```ts
const link = await stripe.v2.core.accountLinks.create({
  account: account.id,
  use_case: {
    type: 'account_onboarding',
    account_onboarding: {
      configurations: ['recipient'],
      refresh_url: `${APP_URL}/studio/payouts?refresh=1`,
      return_url: `${APP_URL}/studio/payouts?return=1`,
    },
  },
});
```

3. On return, and on every account update event, retrieve the account and set `charges_enabled` / `payouts_enabled` on the creator from the status of the `stripe_transfers` capability and outstanding requirements. Only creators whose transfers capability is active can publish products.
4. The payouts page shows status, a "Finish setup" button while requirements are due, and an "Open Stripe dashboard" button that opens the creator's Express Dashboard through a login link.
5. Start with creators in EU/EEA countries and the UK. Check Stripe's cross-border transfer rules before allowing creators from other countries.

**2. Products and prices**

- Publishing a product creates (or updates) a Stripe Product and Price on the platform account: `unit_amount = price_cents`, `currency`, `tax_behavior: 'inclusive'`, `recurring: { interval }` for subscriptions, and a `tax_code` for digital products.
- Ask the user to confirm the tax code with their tax advisor: e-books and online services can be taxed at different VAT rates. Store the chosen code in one constant.
- A price change creates a new Price and archives the old one; never edit a Price.

**3. Checkout (one-off cookbook)**

A Server Action `createCheckoutSession(productId, code?)`:

```ts
const session = await stripe.checkout.sessions.create({
  mode: 'payment',
  line_items: [{ price: product.stripe_price_id, quantity: 1 }],
  customer: buyer?.stripe_customer_id,          // or customer_email / customer_creation
  customer_creation: buyer?.stripe_customer_id ? undefined : 'always',
  automatic_tax: { enabled: true, liability: { type: 'self' } },
  invoice_creation: { enabled: true, invoice_data: { issuer: { type: 'self' } } },
  billing_address_collection: 'auto',
  allow_promotion_codes: !code,
  discounts: code ? [{ promotion_code: promo.stripe_promotion_code_id }] : undefined,
  payment_intent_data: { transfer_group: `product_${product.id}` },
  client_reference_id: buyer?.id,
  metadata: { product_id: product.id, creator_id: product.creator_id },
  success_url: `${APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
  cancel_url: `${APP_URL}/@${creator.handle}/${product.slug}`,
});
```

Use dynamic payment methods (manage them in the Stripe Dashboard) so Apple Pay, Google Pay, PayPal, Klarna and SEPA appear where available. Buyers do not need an account to pay.

**4. Checkout (subscription vault)**

Same as above with `mode: 'subscription'`, no `invoice_creation`, and `subscription_data: { invoice_settings: { issuer: { type: 'self' } }, metadata: { product_id, creator_id } }`. Each paid invoice triggers its own transfer.

**5. Webhook handler** (`/api/stripe/webhook`)

Verify the signature, then insert the event id into `stripe_events`; if it already exists, return 200 and stop. Process in a database transaction and return 200 quickly. Use idempotency keys on every Stripe call made from a webhook (for example `transfer_${order.id}`).

| Event | Action |
| --- | --- |
| `checkout.session.completed` | If `payment_status = 'paid'` and mode is payment: find or create the buyer profile by email, save `stripe_customer_id`, create the order, run `calculateSplit()`, create the transfer, create the entitlement, send the welcome email. If unpaid (SEPA and similar): create the order as pending and wait. Subscription mode: create the entitlement only; money is handled on `invoice.paid` |
| `checkout.session.async_payment_succeeded` | Same as paid above |
| `checkout.session.async_payment_failed` | Mark the order failed, email the buyer a retry link |
| `invoice.paid` | For subscription invoices: create an order row for the period, create the transfer from that invoice's charge, set the entitlement `active` with `current_period_end` |
| `invoice.payment_failed` | Entitlement `past_due`, email with the update-payment link (Customer Portal) |
| `customer.subscription.updated` | Sync status and `current_period_end` |
| `customer.subscription.deleted` | Entitlement `canceled` |
| `charge.refunded` | Update `amount_refunded` and status; reverse the transfer proportionally (`transfers.createReversal`); revoke the entitlement on a full refund |
| `charge.dispute.created` | Mark the order `disputed`, reverse the creator's transfer for the disputed amount, alert admin |
| `charge.dispute.closed` | If won: transfer again to the creator; if lost: status `dispute_lost`, entitlement `revoked` |
| Account update events (v2, on a separate thin-event endpoint) | Re-fetch the account and update `charges_enabled` / `payouts_enabled` |

**The transfer call**

```ts
await stripe.transfers.create(
  {
    amount: split.creator_amount,
    currency: order.currency,
    destination: creator.stripe_account_id,
    source_transaction: chargeId,     // funds move when the charge settles
    transfer_group: `order_${order.id}`,
    metadata: { order_id: order.id },
  },
  { idempotencyKey: `transfer_${order.id}` },
);
```

**6. Refunds**

- Buyers ask for refunds by email; admins refund from the admin panel, which calls `stripe.refunds.create` on the platform charge. Policy: refund within 14 days if fewer than 3 recipes were opened (log opens).
- The `charge.refunded` webhook reverses the creator's transfer in proportion and updates the order. Tax is reversed by Stripe Tax automatically.
- Because the buyer gets immediate access to digital content, the checkout must show and record the EU waiver of the 14-day withdrawal right (see Security, privacy and legal).

**7. Customer Portal**

Enable Stripe's Customer Portal for subscriptions: update card, cancel, view invoices. Link to it from the buyer's account page with a portal session created on the server.

**8. Testing Stripe**

- Run `stripe listen --forward-to localhost:3000/api/stripe/webhook` during development.
- Use test cards for success, 3-D Secure, decline and dispute, and test clocks to fast-forward subscription renewals.
- Create test connected accounts through the real onboarding flow using Stripe's test data.
- Verify in the Stripe Dashboard after each test purchase: charge on platform, tax amount, transfer to creator equal to `creator_amount`.

Before coding, check every call above against Stripe's current API reference (run `stripe docs` or read docs.stripe.com). Stripe updates its APIs often; if a parameter has changed, follow the docs and note it in `DECISIONS.md`.

## Pages and routes

The app has four areas: public, buyer, creator studio and admin. Public pages are statically rendered and revalidated on change; everything behind login is rendered on the server per request.

**Route map**

| URL | Screen | Access |
| --- | --- | --- |
| `/` | Landing page for creators: "Sell your recipes from your link in bio" | Public |
| `/pricing` | Fees explained with the money math example | Public |
| `/@handle` | Creator storefront | Public |
| `/@handle/product-slug` | Product page | Public |
| `/@handle/product-slug/r/recipe-slug` | Preview recipe (free) | Public, previews only |
| `/login` | Email magic link | Public |
| `/auth/callback` | Magic-link landing | Public |
| `/checkout/success` | Payment confirmation, auto sign-in | Public, needs `session_id` |
| `/library` | All products the buyer owns | Buyer |
| `/library/product-id` | One cookbook or vault: recipe grid with search and filters | Buyer with entitlement |
| `/r/recipe-id` | Full recipe | Buyer with access, or owner |
| `/r/recipe-id/cook` | Cook mode | Same as above |
| `/shopping-list` | Combined shopping list | Buyer |
| `/account` | Email, language, subscriptions (Customer Portal), invoices, delete account | Buyer |
| `/studio` | Creator home: setup checklist, today's sales, quick actions | Creator |
| `/studio/profile` | Handle, name, bio, photos, socials, brand colour, live preview | Creator |
| `/studio/payouts` | Stripe onboarding status, Express Dashboard link | Creator |
| `/studio/recipes` | Recipe list with search, status, bulk actions | Creator |
| `/studio/recipes/new` and `/studio/recipes/id` | Recipe editor with AI import | Creator |
| `/studio/products` | Product list | Creator |
| `/studio/products/new` and `/studio/products/id` | Product editor | Creator |
| `/studio/codes` | Discount codes | Creator |
| `/studio/sales` | Sales, revenue, payouts, top recipes | Creator |
| `/admin` | Creators, orders, refunds, reviews, platform revenue | Admin |
| `/legal/terms`, `/legal/privacy`, `/legal/imprint`, `/legal/creator-terms` | Legal pages | Public |

**Creator storefront (`/@handle`)**

- Cover image (16:9 on mobile, max 1200 px wide), round avatar overlapping it, name, handle, bio, social icons
- Product cards: cover, title, recipe count, price, "Subscription" badge with interval, short description
- "Free recipes" strip with up to 6 preview recipes from all products
- Footer: "Made with Cookdrop — sell your recipes" linking to `/`
- Open Graph image generated per creator (name, avatar, cover) so links look good when shared
- If the creator is suspended or not active: a friendly 404

**Product page (`/@handle/product-slug`)**

- Hero: cover, title, creator, price, primary button "Get the cookbook — €19" (or "Join for €6.99/month")
- What's inside: recipe count, total cook-time range, diets covered, "Includes PDF", "Works on any phone"
- Recipe grid: preview recipes open in full; the rest show photo and title with a lock icon
- Reviews: average rating and up to 10 latest
- FAQ: refunds, how access works, PDF, subscription cancel
- Sticky buy button on mobile that stays visible while scrolling
- `?code=MARIE20` in the URL pre-applies that code and shows the discounted price
- If the buyer already owns it: the button reads "Open in your library"

**Checkout success (`/checkout/success`)**

1. Read `session_id`, retrieve the session on the server.
2. Poll the database for the order created by the webhook (every 1.5 s, up to 30 s).
3. When found: sign the buyer in by generating a Supabase magic-link session on the server for that email, but only if the session completed less than 60 minutes ago and was never used for sign-in before (store \`signin\_used\_at\` on the order). Then redirect to the product in `/library`.
4. If not found in time: show "Payment received. We've emailed your access link," with a button to resend.

**Buyer library and recipe screens**

- `/library` shows owned products as large cards grouped by creator, plus "Recently cooked" and "Favourites"
- `/library/product-id` has a search bar, filter chips (time under 15, 30, 60 min; diet; tags) and sort (newest, quickest)
- `/r/recipe-id` shows the photo, title, times, servings stepper, metric/US toggle, ingredient list with checkboxes, "Add to shopping list", steps, nutrition if present, "Watch the reel", "Start cooking" button and a favourite heart

**Creator studio home (`/studio`)**

- Setup checklist until complete: profile done, payouts connected, first recipe, first product published, link copied to bio
- Today, last 7 days, last 30 days: sales count, revenue, creator earnings
- Big "Copy your link" button for `cookdrop.app/@handle`
- Quick actions: new recipe, import from reel, new discount code

## Feature specs

Each feature below lists what it must do. Pure logic (scaling, units, merging, splitting money) lives in `/lib` as tested functions with no database or UI code.

**Recipe editor**

- Fields: title, photo (drag, paste or camera; cropped to 4:5 and 16:9; stored as WebP under 300 KB), description, servings, prep and cook minutes, ingredient groups ("For the sauce"), ingredients, steps, tags, diets, nutrition (optional), reel URL
- Ingredient row: amount (accepts `1/2`, `1 1/2`, `0.5`, `½`), unit (dropdown with free text), item, note ("finely chopped")
- Paste a block of ingredient text and it splits into rows with the parser below
- Steps: reorder by drag, optional timer per step (detected from text like "bake 25 minutes" and suggested)
- Autosave every 3 seconds as a draft; "Published" toggle
- Live preview on desktop (side by side) and as a tab on mobile

**AI recipe import**

- Input: pasted caption or transcript, and an optional reel URL (store it; do not scrape Instagram or TikTok)
- Server Action calls the Anthropic API with a system prompt that returns JSON matching the recipe Zod schema: title, servings, times, ingredients (amount, unit, item, note), steps (text, timer\_seconds), tags, diets
- Rules in the prompt: never invent quantities; if a quantity is missing set `amount: null` and add `"needs_review": true`; keep the creator's wording in steps; convert "a cup" to amount 1, unit cup
- The result opens in the editor with fields that need review highlighted in amber
- Rate limit: 50 imports per creator per day; log each in `ai_imports`

**Servings scaler and unit conversion** (`/lib/recipes/scale.ts`, `/lib/recipes/units.ts`)

- Scale every amount by `newServings / baseServings`; amounts of `null` stay as written ("salt to taste")
- Display rounding: fractions for cups and spoons (¼, ⅓, ½, ⅔, ¾), whole grams above 10 g, one decimal below, whole eggs and pieces rounded to the nearest ½
- Unit systems: metric (g, kg, ml, l) and US (oz, lb, cup, tbsp, tsp, fl oz). Convert volume↔volume and weight↔weight only; never volume↔weight. Spoons and pinches stay as they are in both systems
- The buyer's choice of servings and units is remembered per recipe in local storage

**Shopping list**

- "Add to shopping list" adds the recipe's ingredients at the chosen servings
- Items with the same normalised name and compatible units merge (200 g + 0.5 kg flour = 700 g flour)
- Grouped by aisle using a keyword map (produce, dairy, meat and fish, pantry, spices, other)
- Check off items; "Clear checked"; "Share list" copies a plain-text list
- Saved on the server so it syncs across devices

**Cook mode**

- Full screen, one step per screen, swipe or tap to move, step counter "3 of 9"
- Text at least 22 px; ingredients used in the step shown above it at the current scale
- Screen Wake Lock API keeps the screen on; a fallback message if not supported
- Timer button on steps with `timer_seconds`; several timers can run, shown in a bar; vibration and sound when done
- Works offline once the recipe has been opened

**Search and filters**

- Postgres full-text search over title, ingredients and tags, limited to recipes the buyer can access
- Filters: total time, diet, tags; results update as you type (debounced 200 ms)

**PDF export**

- `/api/pdf/product-id` checks access, then returns a cached PDF from storage or generates one with `@react-pdf/renderer`
- Layout: cover page (product cover, title, creator), contents with page numbers, one recipe per page (photo, ingredients, steps), creator links on the last page
- Footer on every page: "Licensed to buyer@email.com" as a light watermark
- Cache key includes the product's last-updated time

**PWA and offline**

- Web app manifest with name, icons (192, 512, maskable), theme colour, `display: standalone`, start URL `/library`
- Service worker caches the app shell and every recipe page and photo the buyer opens
- An "Add to home screen" hint after the second visit (iOS: show the Share → Add to Home Screen instructions)

**Discount codes**

- Creator creates a code: name, percent off, product or all products, max uses, expiry
- Server creates a Stripe Coupon (`applies_to.products`) and Promotion Code on the platform account
- Codes are case-insensitive; deactivating in the studio deactivates the Promotion Code

**Creator sales dashboard**

- Cards: gross sales, creator earnings, number of sales, active subscribers, for today, 7 days, 30 days, all time
- A daily earnings line chart for the last 30 days
- Table of orders: date, product, buyer country, total, tax, platform fee, Stripe fee, creator earnings, status; CSV export
- Top recipes by opens; conversion on the product page (views → checkouts → sales)

**Emails** (React Email, sent through Resend)

| Email | Sent when |
| --- | --- |
| Magic link | Login request |
| Welcome to your cookbook | First paid order for a product, with an "Open your cookbook" button |
| Receipt | Stripe sends the invoice; we do not duplicate it |
| Payment failed | `invoice.payment_failed`, with the Customer Portal link |
| Subscription ended | `customer.subscription.deleted` |
| New sale | To the creator on every sale (can be turned off) |
| Payouts not set up | To a creator 24 h after sign-up if onboarding is incomplete |
| New recipes added | To subscribers when a creator publishes new recipes to a vault (weekly digest at most) |

**Reviews**

- Buyers can rate a product 1–5 with an optional comment once they have opened 3 recipes
- Creators can reply once; admins can hide reviews

## Design system

The look is warm, editorial and photo-first, like a good food magazine on a phone: big food photos, calm type and one confident accent colour. The creator's food is the hero; Cookdrop's own UI stays quiet.

**Foundations**

| Token | Value |
| --- | --- |
| Font, headings | "Fraunces" (serif), weights 600 and 700 |
| Font, body and UI | "Inter", weights 400, 500, 600 |
| Type scale (mobile) | 32 / 24 / 20 / 17 / 15 / 13 px; body 17 px, line height 1.5 |
| Background | Warm off-white `#FBF8F3`; cards `#FFFFFF` |
| Text | `#1F1B16` primary, `#6B6259` secondary |
| Accent (default) | Tomato `#E4572E`; on storefronts, the creator's `brand_color` replaces it |
| Success / warning / error | `#2F855A` / `#C77D00` / `#C53030` |
| Radius | 12 px cards and inputs, 999 px buttons and chips |
| Spacing | 4 px base: 4, 8, 12, 16, 24, 32, 48 |
| Shadow | One soft shadow for cards only: `0 1px 2px rgb(0 0 0 / .06), 0 4px 16px rgb(0 0 0 / .06)` |
| Dark mode | Supported for the buyer app and cook mode; storefronts stay light |

Check that every creator `brand_color` keeps AA contrast with white button text; if not, darken it automatically.

**Mobile-first rules**

- Design at 375 px first. Tap targets at least 44 × 44 px. Primary actions in reach of the thumb (bottom of screen)
- One primary button per screen. Buy buttons are full width and sticky on mobile
- Images: `next/image`, responsive sizes, blur placeholders, lazy loading below the fold
- No hover-only interactions. No horizontal scrolling except intentional carousels
- Respect safe areas (`env(safe-area-inset-*)`) so nothing hides under the iPhone home bar
- The Instagram and TikTok in-app browsers are the main target: test checkout, magic links and Apple Pay inside them

**Core components** (built on shadcn/ui)

| Component | Notes |
| --- | --- |
| Recipe card | 4:5 photo, title (2 lines max), total time, lock icon if locked, heart |
| Product card | Cover, title, recipe count, price, subscription badge |
| Price tag | Shows strike-through original price when a code applies |
| Servings stepper | − / number / +, range 1–50 |
| Unit toggle | Segmented control "Metric / US" |
| Ingredient row | Checkbox, scaled amount, unit, item, note in secondary text |
| Step card | Step number, text, timer chip |
| Timer bar | Floating bar with running timers |
| Bottom nav (buyer) | Library, Search, Shopping list, Account |
| Studio nav | Bottom nav on mobile, side nav from 1024 px |
| Empty states | Friendly illustration-free message plus one action button |
| Toasts | Saved, copied, error, with undo where it makes sense |

**Motion**

Short and subtle: 150–200 ms ease-out for presses and sheets, a gentle fade on images loading. Respect `prefers-reduced-motion`.

**Tone of voice**

Friendly, short and direct: "You're in! Let's cook." not "Your transaction has been processed successfully." Never use jargon like "entitlement" or "connected account" in the UI.

## Security, privacy and legal

Paid recipes must only be readable by people who paid, money events must only come from Stripe, and the app must meet German and EU consumer and privacy law before taking real money. The legal items below are what to build; the user's lawyer and Steuerberater approve the final wording.

**Security**

- **Access control in the database:** RLS on every table (see Data model). Paid recipe content is never sent to the browser unless `has_recipe_access()` is true; locked cards only receive public fields.
- **Auth:** Supabase magic links only, no passwords. Sessions in HTTP-only, secure, SameSite=Lax cookies. Admin role set only by SQL, never through the app.
- **Webhooks:** verify every Stripe signature with the raw body; reject anything older than 5 minutes; process each event id once.
- **Never trust the client for money:** price, fee, currency and product always come from the database on the server.
- **Rate limits** (per IP and per user): login 5/hour, checkout creation 20/hour, AI import 50/day, review posting 10/day.
- **Uploads:** images only (JPEG, PNG, WebP, HEIC), max 10 MB, re-encoded to WebP on the server, EXIF stripped, random file names.
- **Headers:** strict Content Security Policy allowing Stripe, Supabase, PostHog and Sentry only; HSTS; `X-Frame-Options: DENY` except where Stripe needs frames.
- **Secrets:** only in environment variables; the service role key and Stripe secret key are never imported into Client Components (add an ESLint rule and a `server-only` import guard).
- **Dependencies:** `npm audit` in CI; Dependabot or Renovate on.
- **Logs:** never log emails in full, card data, tokens or Stripe secrets.

**Privacy (GDPR)**

- Host data in the EU (Supabase and Vercel EU regions, PostHog EU cloud).
- Sign data processing agreements with every processor: Supabase, Vercel, Stripe, Resend, PostHog, Sentry, Anthropic. List them in the privacy policy.
- Cookie banner with "Reject all" as easy as "Accept all". Analytics runs cookieless until consent; essential cookies (login session) need no consent.
- Account page: download my data (JSON) and delete my account. Deletion removes the profile, shopping lists, favourites and reviews, but keeps order and invoice records for as long as tax law requires, with the email replaced by a hash where possible.
- Send AI import text to the Anthropic API only from creators, never buyer data.

**Consumer law for digital content (EU)**

- Buyers in the EU normally have a 14-day right of withdrawal, which ends early for digital content only if they expressly agree to immediate access and confirm they lose that right. The product page shows a required checkbox before the buy button: "I want immediate access and understand that I lose my right of withdrawal once access starts."
- Store the agreement time in the Checkout Session metadata and on the order, and repeat it in the welcome email (a durable record).
- Show the final price including VAT on the product page and before payment.
- Subscriptions: show the renewal price and interval clearly, and make cancellation as easy as sign-up (one click to the Customer Portal from the account page).

**Legal pages** (templates with placeholders; the user fills the details)

| Page | Contents |
| --- | --- |
| Impressum (`/legal/imprint`) | Legally required in Germany: name, address, contact, VAT ID, business registration |
| Privacy policy | Data collected, purposes, processors, retention, rights, contact |
| Terms for buyers | Licence for personal use only, no resale or sharing, refunds, subscriptions, withdrawal waiver |
| Terms for creators | Fees, payouts via Stripe, creator guarantees they own their content, takedown and suspension rules, Stripe Connected Account Agreement acceptance |

**Platform obligations to flag to the user**

- **VAT:** the platform collects and remits VAT on every sale, so it must be registered (in Germany, plus the EU OSS scheme for sales to other EU countries) before going live.
- **Seller reporting (DAC7):** EU platforms must report information about their sellers' income to the tax authority each year. The creator onboarding must collect the data needed; check whether Stripe's platform tax reporting can cover it.
- **Content rights:** add a "Report this content" link on product pages and an admin queue to handle copyright complaints.

## Build milestones

There are eight milestones, built in order. Each ends with a working, deployed app on a preview URL and all its checks ticked. Milestones 1–6 make a sellable product; 7 and 8 make it great.

**M1. Foundation**

Next.js app, Tailwind and shadcn, Supabase project, first migration (profiles, creators), magic-link login, env validation, CI (lint, types, tests), Sentry, deploy to Vercel.

- [ ] A user can sign in by magic link and sign out
- [ ] Signing up as a creator claims a unique handle; invalid or taken handles are rejected
- [ ] CI passes on every push; the preview deploy works

**M2. Recipes and storefront**

Recipes and products tables with RLS, recipe editor (manual), image upload, product editor (without Stripe), public storefront and product page with previews and locked cards.

- [ ] A creator can create, edit, reorder and publish recipes and a product
- [ ] `/@handle` and the product page render correctly at 375 px and 1280 px
- [ ] A logged-out user cannot fetch a locked recipe's ingredients or steps (verified by a test calling the database directly)

**M3. Stripe Connect onboarding**

Accounts v2 creation, hosted onboarding link, return and refresh handling, account update events, payouts page, publish blocked until transfers are enabled.

- [ ] A test creator completes onboarding with Stripe test data and the studio shows "Payouts ready"
- [ ] Abandoning onboarding shows "Finish setup" and resuming works
- [ ] Express Dashboard link opens for an onboarded creator

**M4. Checkout, tax, transfers and access**

Stripe Product and Price sync, Checkout Sessions for one-off and subscription, Stripe Tax, webhook handler with idempotency, `calculateSplit()`, transfers, orders, entitlements, success page with one-time auto sign-in, welcome email, buyer library.

- [ ] A test purchase from Germany and one from France each charge the right VAT, and the transfer equals `creator_amount` to the cent
- [ ] Replaying the same webhook event creates no duplicate order or transfer
- [ ] A SEPA test payment unlocks access only after it succeeds
- [ ] A subscription renews with a test clock and creates a second order and transfer
- [ ] A buyer who already owns a product sees "Open in your library"

**M5. The vault**

Recipe view, servings scaler, unit conversion, shopping list, cook mode with wake lock and timers, search and filters, favourites, recipe opens.

- [ ] Unit tests cover scaling, rounding, unit conversion and list merging (at least 30 cases)
- [ ] Cook mode keeps the screen on in iPhone Safari and Android Chrome
- [ ] A buyer can go from the bio link to cook mode of a bought recipe in under 2 minutes (timed end-to-end test path)

**M6. Refunds, disputes, legal and launch readiness**

Refund flow in admin, transfer reversals, dispute handling, Customer Portal, withdrawal-waiver checkbox, legal page templates, cookie banner, data export and delete, admin panel basics.

- [ ] A full refund reverses the creator's transfer and removes access; a partial refund reverses proportionally
- [ ] A test dispute reverses the transfer; winning it re-sends it
- [ ] Canceling in the Customer Portal ends access at the period end
- [ ] Stripe Dashboard totals reconcile with the orders table for all test payments

**M7. Creator growth tools**

AI recipe import, discount codes, sales dashboard with chart and CSV, creator emails, reviews.

- [ ] A pasted caption becomes a reviewed recipe draft in under 15 seconds, with missing amounts flagged
- [ ] `?code=` pre-applies a discount and Stripe charges the discounted price with correct tax
- [ ] Dashboard totals match the orders table

**M8. Polish: PDF, PWA, performance, German**

PDF export with watermark, manifest and service worker, offline recipes, Open Graph images, German translation, performance pass.

- [ ] Lighthouse mobile: Performance ≥ 90, Accessibility ≥ 95 on storefront, product page and recipe page
- [ ] A previously opened recipe works in flight mode
- [ ] The PDF of a 35-recipe cookbook generates in under 20 seconds and is cached

**Test plan**

| Level | Tool | What it covers |
| --- | --- | --- |
| Unit | Vitest | `calculateSplit`, scaling, units, shopping-list merge, ingredient parser, Zod schemas |
| Database | Vitest + Supabase local | Every RLS policy, tested as anonymous, buyer, other buyer, creator, other creator |
| Webhooks | Vitest + Stripe fixtures | Every event in the webhook table, including duplicates and out-of-order delivery |
| End-to-end | Playwright (iPhone 14 and Desktop Chrome profiles) | Creator onboarding to published product; buyer purchase to cook mode; refund; subscription cancel |
| Manual | Real phones | Checkout and magic link inside the Instagram and TikTok in-app browsers, Apple Pay, Google Pay |

**Seed data**

`supabase/seed.sql` creates one demo creator (`@demo.kitchen`), 12 realistic recipes with photos from a free stock source, one €19 cookbook with 3 previews, one €6.99/month vault, and one demo buyer who owns the cookbook. Every developer and every end-to-end run starts from this seed.

**Go-live checklist (done by the user, not Claude)**

- [ ] Business registered, VAT and OSS registration in place, Stripe Tax registrations added
- [ ] Stripe account activated; live keys set in Vercel; live webhook endpoints created
- [ ] Lawyer approved legal pages and creator terms
- [ ] One real purchase made and refunded end to end in live mode

## Sources

- [Stripe: Marketplace quickstart (Accounts v2, account links, Checkout with Connect)](https://docs.stripe.com/connect/marketplace/quickstart)
- [Stripe: Tax for marketplaces (platform liable, withholding collected tax)](https://docs.stripe.com/tax/tax-for-marketplaces)
- [Stripe: Connect best practices for agents](https://docs.stripe.com/.well-known/skills/stripe-best-practices/references/connect.md)
- [Stripe: Connected account types and controller properties](https://docs.stripe.com/connect/accounts)

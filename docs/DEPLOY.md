# Deploying Cookdrop on Ploi

How to set up Cookdrop on a Ploi-managed Hetzner server. Until go-live, `cookdrop.app` itself is the test environment: Stripe test mode, database `cookdrop_staging` (DECISIONS D16). Decisions behind this are in `DECISIONS.md` (D1, D8, D9, D16). Steps marked **(Ploi UI)** are done in the Ploi dashboard; check the exact menu names there, as Ploi's UI changes over time.

## 1. Server

1. **(Ploi UI)** Connect your Hetzner Cloud API token, then create a server: Germany (Nuremberg or Falkenstein), Ubuntu LTS, **8 GB RAM**, type "Server" with **PostgreSQL** (latest) and **Node.js 24**. No PHP or MySQL needed.
2. **(Ploi UI)** Firewall: allow only 22, 80, 443. Enable automatic security updates and fail2ban if not on by default.
3. **(Ploi UI)** SSH: keys only (password login off).

## 2. Database

SSH into the server and run the setup script once per environment, as the Postgres superuser. Use long random URL-safe passwords (`openssl rand -hex 24`; base64 passwords contain `/` and `+`, which break the connection URLs) and keep them for step 4.

```sh
cd {SITE_DIRECTORY}   # after the site exists (step 3), e.g. /home/<site user>/cookdrop.app
sudo -u postgres psql -v db=cookdrop_staging -v owner_pw='OWNER_PASSWORD' -v app_pw='APP_PASSWORD' \
  -f scripts/db-setup.sql postgres
```

Postgres must listen on localhost only (Ploi's default). Don't open port 5432 in the firewall.

## 3. Site

1. **(Ploi UI)** Create site `cookdrop.app`, project type **Node.js**, linked to the GitHub repo, branch `main`.
2. DNS: `A @ → <server IP>` (and `www` if you want it to redirect).
3. **(Ploi UI)** Daemon (supervisor) running in the site directory: `npm run start -- -p 3001`, as the site user. The port must match `proxy_pass` below.
4. **(Ploi UI) nginx:** keep Ploi's `include` lines and the SSL lines. Remove Ploi's default `add_header` lines and the `favicon.ico`/`robots.txt` locations (they 404 instead of reaching the app). Add the upload limit inside `server { }` and use this `location /`:

```nginx
client_max_body_size 12m;   # photo uploads are up to 10 MB

location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    # Overwrite, never append: the app trusts X-Real-IP for rate limits.
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 60s;
}
```

Let's Encrypt checks the domain by fetching a file that certbot writes to the site's `public/` folder. Ploi's own include (`ploi/cookdrop.app/server/disable-basic-auth-well-known.conf`) already serves `/.well-known/acme-challenge/` from the server's `root`, so the `server { }` block itself needs `root /home/SITE_USER/cookdrop.app/public;` (right under `server_name`). Ploi's Node.js template has none; without it the check gets nginx's 404. Remove any other acme location from the site config, such as Ploi's `location ~ /.well-known/acme-challenge { root /var/www/html; }`: a regex location wins over the include and sends the check to the wrong folder. Don't add your own either.

`public/` must exist before the first certificate (the deploy script creates it if missing). Then **(Ploi UI)** issue the Let's Encrypt certificate. Until then the site is http-only, and pages show unstyled: the security policy upgrades the stylesheet requests to https, which fails.

Security headers come from the app (`next.config.ts`); don't add them in nginx too.

## 4. Environment

**(Ploi UI)** Edit the site's `.env` with every name in `.env.example`:

| Name | Value (test environment on cookdrop.app) |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://cookdrop.app` |
| `DATABASE_URL` | `postgres://cookdrop_app:APP_PASSWORD@localhost:5432/cookdrop_staging` |
| `DATABASE_MIGRATE_URL` | `postgres://cookdrop_owner:OWNER_PASSWORD@localhost:5432/cookdrop_staging` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` (different per environment) |
| `MAIL_HOST`, `MAIL_PORT` | `mail.privateemail.com`, `587` |
| `MAIL_USERNAME`, `MAIL_PASSWORD` | `hi@cookdrop.app` and its mailbox password |
| `MAIL_ENCRYPTION` | `tls` (STARTTLS on 587; `ssl` for port 465) |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | `hi@cookdrop.app`, `Cookdrop` |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | From Sentry (EU, de.sentry.io) |
| `NEXT_PUBLIC_POSTHOG_KEY` | From PostHog EU; enable cookieless mode in the project settings |
| `STRIPE_SECRET_KEY` | Stripe test secret key (`sk_test_…`); the app refuses live keys until go-live (D14) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the checkout event destination (section 8, step 6) |
| `STRIPE_CONNECT_WEBHOOK_SECRET` | Signing secret of the Accounts v2 event destination (section 8) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | A **Cookdrop-only** IAM user limited to the `cookdrop/` folder (policy below) |
| `AWS_DEFAULT_REGION` | `eu-central-1` |
| `AWS_BUCKET` | The shared bucket's name |
| `AWS_USE_PATH_STYLE_ENDPOINT` | `false` |
| `STORAGE_PREFIX` | `cookdrop` (optional, that's the default). Leave `AWS_ENDPOINT` unset on AWS. |

**Email check (once):** test the SMTP login from the site directory before the first deploy:

```sh
node --env-file=.env -e "require('nodemailer').createTransport({host:process.env.MAIL_HOST,port:+process.env.MAIL_PORT,requireTLS:true,auth:{user:process.env.MAIL_USERNAME,pass:process.env.MAIL_PASSWORD}}).verify().then(()=>console.log('SMTP OK'),e=>console.log('SMTP failed:',e.code,e.response??''))"
```

Deliverability: `cookdrop.app` needs SPF and DKIM records for Private Email (Namecheap adds them when the domain uses its DNS; otherwise copy them from the Private Email dashboard) and a DMARC record such as `v=DMARC1; p=none`. Without them, login emails land in spam.

**Photo storage:** Cookdrop uses the existing private AWS bucket (shared with Mietklar) and only reads and writes inside `cookdrop/`. Images reach visitors through the app's `/media` route, so the bucket stays private: no bucket policy, CORS or Block Public Access changes (DECISIONS D17).

Give Cookdrop its own IAM user rather than reusing Mietklar's keys, so a leaked Cookdrop key can't read Mietklar's files. **(AWS Console)** IAM → Users → create `cookdrop-app` (no console access) → add this inline policy (replace `BUCKET`) → create an access key:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::BUCKET/cookdrop/*"
    }
  ]
}
```

If the bucket encrypts with a customer-managed KMS key (not the default SSE-S3), also allow `kms:Encrypt`, `kms:Decrypt` and `kms:GenerateDataKey` on that key.

`npm run env:check` (the first deploy step) lists anything missing or invalid by name, and the app also refuses to build or start without it.

## 5. Deploy script

**(Ploi UI)** Replace the site's deploy script with:

```sh
cd {SITE_DIRECTORY}
git pull origin {BRANCH}
mkdir -p public      # certbot writes its check file there
npm ci
npm run env:check    # names any missing or invalid variable, then stops
npm run db:migrate   # stops with the database error (10 s timeout) instead of hanging
npm run build
# Then restart the daemon from step 3.3. Ploi shows the exact restart command for it,
# e.g. sudo supervisorctl restart <daemon-name>:*
```

**(Ploi UI)** Turn off "auto deploy on push". Copy the site's deploy webhook URL into GitHub: repo → Settings → Environments → `staging` → secret `PLOI_STAGING_DEPLOY_WEBHOOK`. CI then deploys only after every check passes.

## 6. Backups

1. **(AWS)** Backups need their own place and key, separate from the app's (the app key can only touch `cookdrop/*`): a private bucket in `eu-central-1` (for example `cookdrop-backups`, with versioning on) and an IAM user that can only write to it.
2. **(Ploi UI)** Add it as a backup destination (S3), then schedule a database backup of `cookdrop_staging` every 6 hours, keeping 14 days.
3. **(Hetzner)** Enable weekly server backups.
4. **Restore test, once before go-live (M6), and after any change to the backup setup.** A backup only counts once it has been restored:
   ```sh
   # on the server, as the ploi user: download the newest dump from the bucket (Ploi → Backups → download), then
   createdb -O cookdrop_owner cookdrop_restore_test
   gunzip -c cookdrop_staging-*.sql.gz | psql -q -d cookdrop_restore_test   # or pg_restore -d … for a .dump file
   psql -d cookdrop_restore_test -c "select count(*) from orders;" -c "select count(*) from \"user\";" \
     -c "select max(created_at) from orders;"
   dropdb cookdrop_restore_test
   ```
   The counts must match the live database (`psql -d cookdrop_staging -c …` with the same queries), and the newest order must be no older than the backup time. Write the date and result in PLAN.md.

## 7. Scheduled jobs (from M7 on, with creator emails)

1. **(Server)** Make a secret with `openssl rand -hex 32` and add `CRON_SECRET=<it>` to the site's `.env` (Ploi → Site → Environment). Redeploy so the app reads it; without it the app refuses to start in production.
2. **(Ploi UI)** Server → Scheduler → add two jobs, run as the site user. Put the same secret in place of `<secret>` (the scheduler doesn't read the site's `.env`):

   | Job | Frequency | Command |
   | --- | --- | --- |
   | Payouts not set up | Every hour | `curl -fsS -H "Authorization: Bearer <secret>" https://cookdrop.app/api/cron/payout-reminders` |
   | New recipes added | Weekly (Monday 09:00) | `curl -fsS -H "Authorization: Bearer <secret>" https://cookdrop.app/api/cron/new-recipes` |

   Each answers `{"job":…,"sent":<emails>}`; a wrong secret gives 401 and a failed run 500 (curl `-f` makes Ploi show it as failed). Run the weekly one only weekly: it sends whatever is new each time it runs.

## 8. Stripe (test mode, from M3 on)

1. **(Stripe Dashboard, test mode)** Connect → finish the platform setup as a **marketplace** where the platform pays out to recipients. Branding (name, icon, colour) shows on the hosted onboarding page.
2. **(Stripe Dashboard)** Developers → API keys: copy the test secret key into `STRIPE_SECRET_KEY`.
3. **(Stripe Dashboard)** Developers → Event destinations → create one for **Accounts v2 events** (thin payload), endpoint `https://cookdrop.app/api/stripe/connect-webhook`, with these events:
   - `v2.core.account.updated`, `v2.core.account.closed`
   - `v2.core.account[requirements].updated`
   - `v2.core.account[configuration.recipient].updated`
   - `v2.core.account[configuration.recipient].capability_status_updated`

   Copy its signing secret into `STRIPE_CONNECT_WEBHOOK_SECRET`.
4. **Locally**, forward the same events with the Stripe CLI and put the printed `whsec_…` into `.env.local`:

```sh
stripe listen --thin-events 'v2.core.account.updated,v2.core.account.closed,v2.core.account[requirements].updated,v2.core.account[configuration.recipient].updated,v2.core.account[configuration.recipient].capability_status_updated' \
  --forward-thin-to localhost:3000/api/stripe/connect-webhook
```

Without the webhook, the payouts page still updates when the creator returns from Stripe or taps "Check again".

### Checkout and subscriptions (from M4 on)

5. **(Stripe Dashboard)** Tax → Settings: add the head office address, then registrations for the countries you sell to (test mode: Germany and France are enough for the M4 checks).
6. **(Stripe Dashboard)** Developers → Event destinations → a second destination for **your account** (snapshot payload), endpoint `https://cookdrop.app/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` (the last three since M6). Copy its signing secret into `STRIPE_WEBHOOK_SECRET`. (Adding events to an existing destination keeps its secret.)
7. **(Stripe Dashboard)** Settings → Payment methods: turn on SEPA Direct Debit and any others buyers should see (Apple Pay, Google Pay, PayPal, Klarna). Checkout shows what's on.
8. **(Stripe Dashboard)** Settings → Customer emails: turn on emails for successful payments, so buyers get their receipt from Stripe (live mode only; test mode sends none).
9. **(Stripe Dashboard)** Settings → Billing → Customer portal: allow updating payment methods, canceling **at the end of the billing period**, and viewing invoice history; save once (the portal needs a saved configuration). Turn off plan switching and quantity changes.
10. **(Stripe Dashboard)** Settings → Billing → Subscriptions and emails → Manage failed payments: keep Smart Retries, and set "If all retries fail" to **cancel the subscription**. Buyers keep access while Stripe retries, then lose it when it cancels.
11. **Locally**, forward the same events with the sandbox key and put the printed `whsec_…` into `.env.local` as `STRIPE_WEBHOOK_SECRET`:

```sh
stripe listen --api-key "$STRIPE_SECRET_KEY" \
  --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,invoice.paid,invoice.payment_failed,customer.subscription.updated,customer.subscription.deleted,charge.refunded,charge.dispute.created,charge.dispute.closed \
  --forward-to localhost:3000/api/stripe/webhook
```


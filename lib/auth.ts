import 'server-only'
import { betterAuth, type BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { magicLink } from 'better-auth/plugins'
import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import * as schema from '@/db/schema'
import { APP_NAME, MAGIC_LINK_TTL_SECONDS } from '@/lib/config'
import { DEFAULT_LOCALE, isLocale } from '@/lib/i18n/locale'
import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { actionEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'
import { safePath } from '@/lib/safe-path'

const purchaseSchema = z.object({ title: z.string().max(200), creator: z.string().max(200) })

/**
 * Signs a buyer in right after they paid (DECISIONS D23). Server-only: never on an HTTP route, so
 * it's reachable only from `signInAfterCheckout`, which checks the order first. Better Auth deletes
 * this session once the email's owner logs in by magic link (the account is still unverified).
 */
const checkoutSignIn = {
  id: 'checkout-sign-in',
  endpoints: {
    signInAfterCheckout: createAuthEndpoint.serverOnly(
      { method: 'POST', body: z.object({ userId: z.uuid() }) },
      async (ctx) => {
        const user = await ctx.context.internalAdapter.findUserById(ctx.body.userId)
        if (!user || user.emailVerified) throw new APIError('FORBIDDEN')
        const session = await ctx.context.internalAdapter.createSession(user.id)
        await setSessionCookie(ctx, { session, user })
        return ctx.json({ ok: true })
      },
    ),
  },
} satisfies BetterAuthPlugin

/**
 * Magic-link-only auth (DECISIONS D4). There is no public /api/auth route: login, verify and
 * sign-out run as Server Actions through `auth.api`, so the attack surface is three actions.
 */
export const auth = betterAuth({
  appName: APP_NAME,
  baseURL: env.NEXT_PUBLIC_APP_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  advanced: {
    database: { generateId: 'uuid' },
    useSecureCookies: env.NEXT_PUBLIC_APP_URL.startsWith('https://'),
  },
  session: {
    expiresIn: 60 * 60 * 24 * 60, // 60 days: buyers come back to cook, not to log in
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      // input: false → never settable through auth endpoints. Admin is set by SQL only.
      role: { type: 'string', input: false, defaultValue: 'buyer' },
      locale: { type: 'string', input: false, required: false },
    },
  },
  // Rate limits are enforced in our Server Actions (lib/dal/rate-limit.ts).
  rateLimit: { enabled: false },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_TTL_SECONDS,
      storeToken: 'hashed',
      async sendMagicLink({ email, token, metadata }) {
        // Link to our own page, which signs in on a tap. Email scanners that pre-open
        // links can't burn the single-use token.
        const url = new URL('/auth/verify', env.NEXT_PUBLIC_APP_URL)
        url.searchParams.set('token', token)
        const next = safePath(metadata?.next, '')
        if (next) url.searchParams.set('next', next)
        // Callers pass the language: the login page's, or the checkout's for the welcome (D33).
        const locale = isLocale(metadata?.locale) ? metadata.locale : DEFAULT_LOCALE

        // After a purchase (lib/checkout.ts) the same link is the welcome email.
        const purchase = purchaseSchema.safeParse(metadata?.purchase)
        if (purchase.success) {
          const t = await getTranslations({ locale, namespace: 'email.welcome' })
          const values = { ...purchase.data, app: APP_NAME }
          await sendEmail({
            to: email,
            subject: t('subject', values),
            ...actionEmail({
              lang: locale,
              url: url.toString(),
              t: {
                preview: t('preview', values),
                heading: t('heading'),
                body: t('body', values),
                button: t('button'),
                ignore: t('ignore', values),
              },
            }),
          })
          return
        }

        const t = await getTranslations({ locale, namespace: 'email.magicLink' })
        await sendEmail({
          to: email,
          subject: t('subject', { app: APP_NAME }),
          ...actionEmail({
            lang: locale,
            url: url.toString(),
            t: {
              preview: t('preview', { app: APP_NAME }),
              heading: t('heading', { app: APP_NAME }),
              body: t('body'),
              button: t('button'),
              ignore: t('ignore'),
            },
          }),
        })
      },
    }),
    checkoutSignIn,
    nextCookies(), // must stay last
  ],
})

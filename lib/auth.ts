import 'server-only'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { magicLink } from 'better-auth/plugins'
import { getTranslations } from 'next-intl/server'
import * as schema from '@/db/schema'
import { APP_NAME, MAGIC_LINK_TTL_SECONDS } from '@/lib/config'
import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email'
import { MagicLinkEmail } from '@/lib/email/templates/magic-link'
import { env } from '@/lib/env'
import { safePath } from '@/lib/safe-path'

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
      locale: { type: 'string', input: false, defaultValue: 'en' },
    },
  },
  // Rate limits are enforced in our Server Actions (lib/dal/rate-limit.ts).
  rateLimit: { enabled: false },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_TTL_SECONDS,
      storeToken: 'hashed',
      async sendMagicLink({ email, token, metadata }) {
        const t = await getTranslations({ locale: 'en', namespace: 'email.magicLink' })
        // Link to our own page, which signs in on a tap. Email scanners that pre-open
        // links can't burn the single-use token.
        const url = new URL('/auth/verify', env.NEXT_PUBLIC_APP_URL)
        url.searchParams.set('token', token)
        const next = safePath(metadata?.next, '')
        if (next) url.searchParams.set('next', next)
        await sendEmail({
          to: email,
          subject: t('subject', { app: APP_NAME }),
          react: MagicLinkEmail({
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
    nextCookies(), // must stay last
  ],
})

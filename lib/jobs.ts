import 'server-only'
import * as Sentry from '@sentry/nextjs'
import { getTranslations } from 'next-intl/server'
import { claimNewRecipes, claimPayoutReminders } from '@/lib/dal/notices'
import { sendEmail } from '@/lib/email'
import { actionEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'

/**
 * Scheduled creator and subscriber emails (spec: Emails; DECISIONS D29), run by /api/cron/<job>,
 * each in the recipient's language (D33).
 * Each returns how many emails went out. One failed email is reported and the rest still go.
 */

const appUrl = (path: string) => new URL(path, env.NEXT_PUBLIC_APP_URL).toString()

async function sendAll(messages: Array<Parameters<typeof sendEmail>[0]>): Promise<number> {
  let sent = 0
  for (const message of messages) {
    try {
      await sendEmail(message)
      sent++
    } catch (error) {
      Sentry.captureException(error)
    }
  }
  return sent
}

/** "Payouts not set up": hourly; once per creator, 24 h after sign-up. */
async function payoutReminders(): Promise<number> {
  const creators = await claimPayoutReminders()
  const messages = await Promise.all(
    creators.map(async (c) => {
      const t = await getTranslations({ locale: c.locale, namespace: 'email.payoutReminder' })
      return {
        to: c.email,
        subject: t('subject'),
        ...actionEmail({
          lang: c.locale,
          url: appUrl('/studio/payouts'),
          t: {
            preview: t('preview'),
            heading: t('heading'),
            body: t('body', { name: c.name }),
            button: t('button'),
            ignore: t('ignore'),
          },
        }),
      }
    }),
  )
  return sendAll(messages)
}

const LISTED = 5

/** "New recipes added": weekly; one email per vault and subscriber, listing what's new. */
async function newRecipes(): Promise<number> {
  const vaults = await claimNewRecipes()
  const messages = await Promise.all(
    vaults.flatMap((vault) =>
      vault.subscribers.map(async ({ email: to, locale }) => {
        const t = await getTranslations({ locale, namespace: 'email.newRecipes' })
        const count = vault.recipes.length
        const listed = vault.recipes.slice(0, LISTED).join(', ')
        const titles = count > LISTED ? t('andMore', { titles: listed, count: count - LISTED }) : listed
        return {
          to,
          subject: t('subject', { vault: vault.title, count }),
          ...actionEmail({
            lang: locale,
            url: appUrl(`/library/${vault.id}`),
            t: {
              preview: t('preview', { vault: vault.title, count }),
              heading: t('heading', { vault: vault.title }),
              body: t('body', { creator: vault.creatorName, count, vault: vault.title, titles }),
              button: t('button'),
              ignore: t('ignore', { vault: vault.title }),
            },
          }),
        }
      }),
    ),
  )
  return sendAll(messages)
}

export const jobs = { 'payout-reminders': payoutReminders, 'new-recipes': newRecipes } as const

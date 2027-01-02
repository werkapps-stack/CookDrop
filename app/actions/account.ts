'use server'

import * as Sentry from '@sentry/nextjs'
import { updateTag } from 'next/cache'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import type { ActionResult } from '@/lib/action-result'
import { auth } from '@/lib/auth'
import { tags } from '@/lib/cache-tags'
import { APP_NAME } from '@/lib/config'
import { createDeletionToken, deleteAccount, deletionTokenUser } from '@/lib/dal/account'
import { ownsSubscription } from '@/lib/dal/library'
import { rateLimit } from '@/lib/dal/rate-limit'
import { requireViewer } from '@/lib/dal/viewer'
import { sendEmail } from '@/lib/email'
import { actionEmail, noticeEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'
import { createPortalSession } from '@/lib/stripe/subscriptions'
import { requestLocale } from '@/lib/i18n/request-locale'

const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{8,250}$/

/**
 * "Manage": opens Stripe's Customer Portal for one of the viewer's subscriptions (update card,
 * cancel, invoices; spec: Stripe integration § 7). A plain form, so it works before JavaScript loads.
 */
export async function openBillingPortal(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const viewer = await requireViewer('/account')
  const subscriptionId = formData.get('subscriptionId')
  if (typeof subscriptionId !== 'string' || !SUBSCRIPTION_ID.test(subscriptionId))
    return { ok: false, error: 'notFound' }
  if (!(await ownsSubscription(viewer.id, subscriptionId))) return { ok: false, error: 'notFound' }
  if (!(await rateLimit(`portal:${viewer.id}`, 20, 60 * 60))) return { ok: false, error: 'rateLimited' }

  let url: string
  try {
    url = await createPortalSession(subscriptionId, new URL('/account', env.NEXT_PUBLIC_APP_URL).toString())
  } catch (error) {
    Sentry.captureException(error)
    return { ok: false, error: 'portalFailed' }
  }
  redirect(url)
}

/** Step 1: email the signed-in user a single-use link to confirm (DECISIONS D21). */
export async function requestAccountDeletion(): Promise<ActionResult> {
  const viewer = await requireViewer('/account')
  if (!(await rateLimit(`delete-account:${viewer.id}`, 3, 60 * 60))) return { ok: false, error: 'rateLimited' }

  const token = await createDeletionToken(viewer)
  const url = new URL('/account/delete', env.NEXT_PUBLIC_APP_URL)
  url.searchParams.set('token', token)
  const locale = await requestLocale()
  const t = await getTranslations({ locale, namespace: 'email.deleteConfirm' })
  await sendEmail({
    to: viewer.email,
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
  return { ok: true }
}

/**
 * Step 2, from the emailed link: deletes the account. The token proves control of the email,
 * which is all a login needs too, so no session is required (the link may open on another device).
 */
export async function confirmAccountDeletion(token: string): Promise<ActionResult> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 128) return { ok: false, error: 'linkInvalid' }
  const userId = await deletionTokenUser(token)
  if (!userId) return { ok: false, error: 'linkInvalid' }

  const result = await deleteAccount(userId)
  if (!result.ok) return result

  if (result.account) {
    const { email, creator, reviewedProductIds } = result.account
    if (creator) {
      updateTag(tags.creator(creator.id))
      updateTag(tags.handle(creator.handle))
    }
    for (const productId of reviewedProductIds) updateTag(tags.reviews(productId))
    const locale = await requestLocale()
    const t = await getTranslations({ locale, namespace: 'email.deleted' })
    await sendEmail({
      to: email,
      subject: t('subject', { app: APP_NAME }),
      ...noticeEmail({
        lang: locale,
        origin: env.NEXT_PUBLIC_APP_URL,
        t: { preview: t('preview', { app: APP_NAME }), heading: t('heading'), body: t('body', { app: APP_NAME }) },
      }),
    }).catch((error) =>
      // The deletion stands even if this last email fails. The message holds only the SMTP code.
      console.warn('[account] deleted-notice email failed', error instanceof Error ? error.message : 'unknown'),
    )
  }
  // Clears this browser's session cookie (the session row is already gone).
  await auth.api.signOut({ headers: await headers() }).catch(() => {})
  redirect('/account/deleted')
}

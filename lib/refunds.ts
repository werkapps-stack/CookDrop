import 'server-only'
import * as Sentry from '@sentry/nextjs'
import { getTranslations } from 'next-intl/server'
import { getOrderForCharge, listAdmins, recordChargeState, saveCreatorReversed } from '@/lib/dal/orders'
import { sendEmail } from '@/lib/email'
import { actionEmail } from '@/lib/email/templates/action'
import { env } from '@/lib/env'
import { readChargeState, settleCreatorShare } from '@/lib/stripe/refunds'
import { creatorShareAfter, orderStatusAfter } from '@/lib/stripe/split'
import { cancelSubscription } from '@/lib/stripe/subscriptions'

/**
 * Refunds and disputes (DECISIONS D26). `charge.refunded`, `charge.dispute.created` and
 * `charge.dispute.closed` all end here: re-read the charge, write the order, take back or return
 * the creator's share so it matches what the buyer kept. Safe to repeat and in any order.
 * Returns the order id.
 */
export async function settleCharge(chargeId: string): Promise<string> {
  const order = await getOrderForCharge(chargeId)
  // Every charge comes from our Checkout; its order may just not be stored yet. Stripe retries.
  if (!order) throw new Error('No order for this charge yet')

  const state = await readChargeState(chargeId)
  const status = orderStatusAfter({ amountTotal: order.amountTotal, refunded: state.refunded, dispute: state.dispute })
  const { cancelSubscription: subscriptionId } = await recordChargeState(order.id, { refunded: state.refunded, status })

  // No transfer yet: the share goes out later, already reduced (lib/checkout.ts). No account: the
  // creator has closed it, so there is nothing to take back.
  if (order.transferId && order.accountId) {
    const target = creatorShareAfter({
      creatorAmount: order.creatorAmount,
      amountTotal: order.amountTotal,
      taken: state.refunded + (state.dispute?.held ?? 0),
    })
    await settleCreatorShare({
      orderId: order.id,
      target,
      currency: order.currency,
      destination: order.accountId,
      chargeId,
    })
    await saveCreatorReversed(order.id, order.creatorAmount - target)
  }
  if (subscriptionId) await cancelSubscription(subscriptionId)
  return order.id
}

/** `charge.dispute.created`: settle, then tell every admin (spec: "alert admin"). */
export async function openDispute(chargeId: string): Promise<void> {
  const orderId = await settleCharge(chargeId)
  // The money is settled; a lost alert must not make Stripe resend the event.
  await alertAdmins(orderId).catch((error) => Sentry.captureException(error))
}

async function alertAdmins(orderId: string) {
  const url = new URL(`/admin/orders/${orderId}`, env.NEXT_PUBLIC_APP_URL).toString()
  const results = await Promise.allSettled(
    (await listAdmins()).map(async (admin) => {
      const t = await getTranslations({ locale: admin.locale, namespace: 'email.disputeOpened' })
      const text = {
        preview: t('preview'),
        heading: t('heading'),
        body: t('body'),
        button: t('button'),
        ignore: t('ignore'),
      }
      await sendEmail({ to: admin.email, subject: t('subject'), ...actionEmail({ url, t: text, lang: admin.locale }) })
    }),
  )
  const failed = results.find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
}

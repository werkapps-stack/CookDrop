import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getFormatter, getLocale, getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { getOrderDetail } from '@/lib/dal/admin'
import { requireAdmin } from '@/lib/dal/viewer'
import { env } from '@/lib/env'
import { formatPrice } from '@/lib/format'
import { StatusBadge } from '@/components/order-status'
import { AdminShell } from '../../admin-shell'
import { RefundForm } from './refund-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('admin.order'))('title'), robots: { index: false } }
}

export default function AdminOrderPage({ params }: PageProps<'/[locale]/admin/orders/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Order params={params} />
    </Suspense>
  )
}

const UUID = /^[0-9a-f-]{36}$/i
/** The spec's refund policy: fewer than this many of the cookbook's recipes opened. */
const POLICY_MAX_OPENED = 3

async function Order({ params }: Pick<PageProps<'/[locale]/admin/orders/[id]'>, 'params'>) {
  const admin = await requireAdmin()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const [detail, t, format] = await Promise.all([
    getOrderDetail(admin, id),
    getTranslations('admin.order'),
    getFormatter(),
  ])
  if (!detail) notFound()
  const { order: o } = detail
  const locale = await getLocale()
  const money = (cents: number) => formatPrice(cents, o.currency, locale)
  const date = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: 'medium', timeStyle: 'short' }) : '–')
  const stripeMode = env.STRIPE_SECRET_KEY?.startsWith('sk_live_') ? '' : 'test/'
  // Same rule as getRefundableOrder(), which the action checks again.
  const refundable =
    (o.status === 'paid' || o.status === 'partially_refunded') && o.stripeChargeId && o.amountRefunded < o.amountTotal
  const withinPolicy = detail.withinRefundWindow && detail.recipesOpened < POLICY_MAX_OPENED

  const rows: [string, string][] = [
    [t('product'), detail.productTitle ?? t('deleted')],
    [t('creator'), detail.handle ? `${detail.creatorName} (@${detail.handle})` : t('deleted')],
    [t('buyer'), detail.buyerEmail ?? t('deleted')],
    [t('country'), o.buyerCountry ?? '–'],
    [t('created'), date(o.createdAt)],
    [t('paid'), date(o.paidAt)],
    [t('total'), money(o.amountTotal)],
    [t('discount'), money(o.amountDiscount)],
    [t('tax'), money(o.amountTax)],
    [t('stripeFee'), money(o.stripeFeeAmount)],
    [t('platformFee'), money(o.platformFeeAmount)],
    [t('creatorAmount'), money(o.creatorAmount)],
    [t('creatorReversed'), money(o.creatorAmountReversed)],
    [t('refunded'), money(o.amountRefunded)],
    [t('waiver'), date(o.withdrawalWaiverAt)],
  ]

  return (
    <AdminShell current="orders" title={detail.productTitle ?? t('title')}>
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge status={o.status} />
        {o.stripePaymentIntentId && (
          <a
            href={`https://dashboard.stripe.com/${stripeMode}payments/${o.stripePaymentIntentId}`}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            {t('openInStripe')}
          </a>
        )}
      </div>

      <dl className="flex flex-col gap-2 rounded-xl bg-card p-5 shadow-card">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right [overflow-wrap:anywhere] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      {refundable && (
        <section aria-labelledby="refund" className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card">
          <h2 id="refund" className="text-xl">
            {t('refundTitle')}
          </h2>
          <p className={withinPolicy ? 'text-success' : 'text-muted-foreground'}>
            {withinPolicy ? t('policyYes') : t('policyNo')}{' '}
            {t('policyFacts', {
              opened: detail.recipesOpened,
              window: detail.withinRefundWindow ? 'in' : 'out',
            })}
          </p>
          <RefundForm
            orderId={o.id}
            remaining={(o.amountTotal - o.amountRefunded) / 100}
            currency={o.currency}
            isSubscription={Boolean(o.stripeSubscriptionId)}
          />
        </section>
      )}

      <details className="rounded-xl bg-card p-5 text-sm shadow-card">
        <summary className="cursor-pointer">{t('stripeIds')}</summary>
        <dl className="mt-3 grid gap-1 break-all text-muted-foreground">
          {(
            [
              ['Order', o.id],
              ['Checkout', o.stripeCheckoutSessionId],
              ['Invoice', o.stripeInvoiceId],
              ['Subscription', o.stripeSubscriptionId],
              ['PaymentIntent', o.stripePaymentIntentId],
              ['Charge', o.stripeChargeId],
              ['Transfer', o.stripeTransferId],
            ] as const
          )
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="inline">{label}: </dt>
                <dd className="inline font-mono">{value}</dd>
              </div>
            ))}
        </dl>
      </details>
    </AdminShell>
  )
}

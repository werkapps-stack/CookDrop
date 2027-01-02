'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { refundOrder } from '@/app/[locale]/admin/actions'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'

/** Full or partial refund. Stripe confirms it by webhook, which updates the order (D26). */
export function RefundForm({
  orderId,
  remaining,
  currency,
  isSubscription,
}: {
  orderId: string
  /** What can still be refunded, in the currency's main unit. */
  remaining: number
  currency: string
  isSubscription: boolean
}) {
  const t = useTranslations('admin.order')
  const tErrors = useTranslations('errors')
  const [state, action, pending] = useActionState(refundOrder, null)

  if (state?.ok) {
    return (
      <p role="status" className="text-success">
        {t('refundSent')}
      </p>
    )
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="orderId" value={orderId} />
      <FormField
        id="amount"
        name="amount"
        label={t('refundAmount', { currency: currency.toUpperCase() })}
        hint={isSubscription ? t('refundHintSubscription') : t('refundHint')}
        defaultValue={remaining.toFixed(2)}
        inputMode="decimal"
        required
      />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-5 accent-primary" />
        {t('refundConfirm')}
      </label>
      <Button type="submit" variant="destructive" disabled={pending} className="self-start">
        {pending ? t('refunding') : t('refund')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(state.error)}
        </p>
      )}
    </form>
  )
}

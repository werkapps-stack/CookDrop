'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { openBillingPortal } from '@/app/actions/account'
import { Button } from '@/components/ui/button'

/** Opens the Customer Portal for one subscription. */
export function ManageSubscription({ subscriptionId, title }: { subscriptionId: string; title: string }) {
  const t = useTranslations()
  const [state, action, pending] = useActionState(openBillingPortal, null)
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <input type="hidden" name="subscriptionId" value={subscriptionId} />
      <Button type="submit" variant="outline" disabled={pending} aria-label={t('account.manageLabel', { title })}>
        {t('account.manage')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  )
}

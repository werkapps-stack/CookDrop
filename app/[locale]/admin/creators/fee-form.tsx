'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { updateCreatorFee } from '@/app/[locale]/admin/actions'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'

/** The creator's platform fee in percent; applies to sales from now on. */
export function FeeForm({ creatorId, feePercent }: { creatorId: string; feePercent: number }) {
  const t = useTranslations('admin.creators')
  const [state, action, pending] = useActionState(updateCreatorFee, null)
  const id = `fee-${creatorId}`
  return (
    <form action={action} className="flex items-end gap-2">
      <input type="hidden" name="creatorId" value={creatorId} />
      <div className="w-28">
        <FormField
          id={id}
          name="feePercent"
          label={t('fee')}
          defaultValue={String(feePercent)}
          inputMode="decimal"
          required
          error={state && !state.ok ? state.error : undefined}
        />
      </div>
      <Button type="submit" variant="outline" disabled={pending}>
        {state?.ok ? t('feeSaved') : t('saveFee')}
      </Button>
    </form>
  )
}

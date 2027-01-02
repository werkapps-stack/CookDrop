'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { requestAccountDeletion } from '@/app/actions/account'
import { Button } from '@/components/ui/button'

export function DeleteAccountRequest() {
  const t = useTranslations()
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null)

  if (result?.ok) {
    return (
      <p role="status" className="font-medium">
        {t('account.deleteSent')}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="destructive"
        className="self-start"
        disabled={pending}
        onClick={() => startTransition(async () => setResult(await requestAccountDeletion()))}
      >
        {t('account.deleteRequest')}
      </Button>
      {result?.error && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${result.error}`)}
        </p>
      )}
    </div>
  )
}

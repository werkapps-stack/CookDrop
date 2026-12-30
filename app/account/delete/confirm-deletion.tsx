'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { confirmAccountDeletion } from '@/app/actions/account'
import { Button, buttonVariants } from '@/components/ui/button'

export function ConfirmDeletion({ token }: { token: string }) {
  const t = useTranslations()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(token ? null : 'linkInvalid')

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <>
          <p role="alert" className="text-destructive">
            {t(`errors.${error}`)}
          </p>
          <Link href="/account" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            {t('account.title')}
          </Link>
        </>
      ) : (
        <Button
          variant="destructive"
          size="lg"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await confirmAccountDeletion(token)
              if (!result.ok) setError(result.error)
            })
          }
        >
          {t('account.confirmButton')}
        </Button>
      )}
    </div>
  )
}

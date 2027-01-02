'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { verifyMagicLink } from '@/app/actions/auth'
import { Button, buttonVariants } from '@/components/ui/button'

export function VerifyForm({ token, next }: { token: string; next?: string }) {
  const t = useTranslations()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(token ? null : 'linkInvalid')

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="text-destructive">
          {t(`errors.${error}`)}
        </p>
        <Link href="/login" className={buttonVariants({ size: 'lg' })}>
          {t('common.logIn')}
        </Link>
      </div>
    )
  }

  return (
    <Button
      size="lg"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await verifyMagicLink(token, next)
          if (!result.ok) setError(result.error)
        })
      }
    >
      {t('verify.submit')}
    </Button>
  )
}

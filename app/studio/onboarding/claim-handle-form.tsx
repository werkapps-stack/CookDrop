'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import type { z } from 'zod'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { claimHandleSchema } from '@/lib/schemas/creator'
import { claimHandleAction } from './actions'

type Input = z.input<typeof claimHandleSchema>
type Output = z.output<typeof claimHandleSchema>

export function ClaimHandleForm({ domain }: { domain: string }) {
  const t = useTranslations('onboarding')
  const [pending, startTransition] = useTransition()
  const [serverError, setServerError] = useState<string | null>(null)
  const form = useForm<Input, unknown, Output>({
    resolver: zodResolver(claimHandleSchema),
    defaultValues: { handle: '', displayName: '' },
  })
  const handle = useWatch({ control: form.control, name: 'handle' })

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null)
    startTransition(async () => {
      const result = await claimHandleAction(values)
      if (!result.ok) setServerError(result.error)
    })
  })

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <FormField
        id="handle"
        label={t('handleLabel')}
        hint={`${domain}/@${handle.replace(/^@/, '').toLowerCase() || 'yourname'}`}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        error={serverError === 'handleTaken' ? serverError : form.formState.errors.handle?.message}
        {...form.register('handle')}
      />
      <FormField
        id="displayName"
        label={t('displayNameLabel')}
        hint={t('displayNameHint')}
        autoComplete="name"
        error={form.formState.errors.displayName?.message}
        {...form.register('displayName')}
      />
      {serverError && serverError !== 'handleTaken' && <ServerError error={serverError} />}
      <Button type="submit" size="lg" disabled={pending}>
        {t('submit')}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {t.rich('agreeTerms', {
          terms: (chunks) => (
            <Link href="/legal/creator-terms" className="underline underline-offset-2">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </form>
  )
}

function ServerError({ error }: { error: string }) {
  const t = useTranslations('errors')
  return (
    <p role="alert" className="text-sm text-destructive">
      {t(error)}
    </p>
  )
}

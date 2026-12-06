'use client'

import { useState, useTransition } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { requestMagicLink } from '@/app/actions/auth'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { loginSchema, type LoginInput } from '@/lib/schemas/auth'

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations('login')
  const tErrors = useTranslations('errors')
  const [pending, startTransition] = useTransition()
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', next } })

  const onSubmit = form.handleSubmit((values) => {
    setServerError(null)
    startTransition(async () => {
      const result = await requestMagicLink(values)
      if (result.ok) setSentTo(values.email)
      else setServerError(result.error)
    })
  })

  if (sentTo) {
    return (
      <div role="status" className="flex flex-col gap-4 rounded-xl bg-card p-6 shadow-card">
        <h2 className="text-xl">{t('sentTitle')}</h2>
        <p>{t('sentBody', { email: sentTo })}</p>
        <Button variant="outline" onClick={() => setSentTo(null)}>
          {t('useOtherEmail')}
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <FormField
        id="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        label={t('emailLabel')}
        error={form.formState.errors.email?.message}
        {...form.register('email')}
      />
      {serverError && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(serverError)}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {t('submit')}
      </Button>
    </form>
  )
}

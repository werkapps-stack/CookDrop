'use client'

import type { ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type Props = ComponentProps<'input'> & {
  id: string
  label: string
  hint?: string
  /** Error key under "errors" in messages/*.json. */
  error?: string
}

/** Labelled input with hint and error, wired for screen readers. */
export function FormField({ id, label, hint, error, ...input }: Props) {
  const t = useTranslations('errors')
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...input} />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {t(error)}
        </p>
      )}
    </div>
  )
}

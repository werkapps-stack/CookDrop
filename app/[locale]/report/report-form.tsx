'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { submitReport } from '@/app/actions/report'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { APP_DOMAIN } from '@/lib/config'
import { REPORT_REASONS } from '@/lib/schemas/report'

/** Which field each validation error belongs to. */
const FIELD_ERRORS = {
  path: 'reportPath',
  reason: 'reportReason',
  details: 'reportDetails',
  name: 'reportName',
  email: 'emailInvalid',
  goodFaith: 'reportGoodFaith',
} as const

export function ReportForm({ path }: { path: string }) {
  const t = useTranslations('report')
  const tErrors = useTranslations('errors')
  const [state, action, pending] = useActionState(submitReport, null)
  const errorFor = (field: keyof typeof FIELD_ERRORS) =>
    state && !state.ok && state.details?.includes(FIELD_ERRORS[field]) ? FIELD_ERRORS[field] : undefined

  if (state?.ok) {
    return (
      <p role="status" className="rounded-xl bg-card p-5 shadow-card">
        {t('sent')}
      </p>
    )
  }
  const select =
    'h-11 rounded-lg border border-input bg-card px-3 text-base focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormField
        id="path"
        name="path"
        label={t('page')}
        hint={t('pageHint', { domain: APP_DOMAIN })}
        defaultValue={path}
        required
        error={errorFor('path')}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor="reason">{t('reason')}</Label>
        <select id="reason" name="reason" required defaultValue="" className={select}>
          <option value="" disabled>
            {t('choose')}
          </option>
          {REPORT_REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`reasons.${r}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="details">{t('details')}</Label>
        <Textarea
          id="details"
          name="details"
          rows={5}
          required
          minLength={10}
          maxLength={2000}
          aria-describedby="details-hint"
          aria-invalid={Boolean(errorFor('details'))}
        />
        <p id="details-hint" className="text-xs text-muted-foreground">
          {t('detailsHint')}
        </p>
      </div>
      <FormField id="name" name="name" label={t('name')} autoComplete="name" required error={errorFor('name')} />
      <FormField
        id="email"
        name="email"
        type="email"
        label={t('email')}
        autoComplete="email"
        required
        error={errorFor('email')}
      />
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="goodFaith" required className="mt-0.5 size-5 shrink-0 accent-primary" />
        {t('goodFaith')}
      </label>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? t('sending') : t('send')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(state.error)}
        </p>
      )}
    </form>
  )
}

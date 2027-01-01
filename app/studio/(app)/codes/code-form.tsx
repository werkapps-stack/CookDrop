'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { createCodeAction } from './actions'

/** Which field each validation error belongs to. */
const FIELD_ERRORS = {
  code: 'codeFormat',
  percentOff: 'codePercent',
  maxRedemptions: 'codeMax',
  expiresOn: 'codeExpiry',
} as const

/** "New code": text, percent off, one product or all, optional limit and last day. */
export function CodeForm({ products }: { products: Array<{ id: string; title: string }> }) {
  const t = useTranslations('codes')
  const tErrors = useTranslations('errors')
  const [state, action, pending] = useActionState(createCodeAction, null)
  const errorFor = (field: keyof typeof FIELD_ERRORS) =>
    state && !state.ok && state.details?.includes(FIELD_ERRORS[field]) ? FIELD_ERRORS[field] : undefined
  const formError = state && !state.ok && !state.details ? state.error : null

  return (
    <form action={action} className="flex flex-col gap-5 rounded-xl bg-card p-5 shadow-card">
      <h2 className="text-xl">{t('new')}</h2>
      <FormField
        id="code"
        name="code"
        label={t('code')}
        hint={t('codeHint')}
        required
        minLength={3}
        maxLength={20}
        pattern="[A-Za-z0-9_\-]{3,20}"
        autoCapitalize="characters"
        autoComplete="off"
        className="uppercase"
        error={errorFor('code')}
      />
      <FormField
        id="percentOff"
        name="percentOff"
        type="number"
        inputMode="numeric"
        label={t('percentOff')}
        min={1}
        max={100}
        required
        error={errorFor('percentOff')}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor="productId">{t('appliesTo')}</Label>
        <select
          id="productId"
          name="productId"
          defaultValue="all"
          className="h-11 rounded-lg border border-input bg-card px-3 text-base focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <option value="all">{t('allProducts')}</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          id="maxRedemptions"
          name="maxRedemptions"
          type="number"
          inputMode="numeric"
          label={t('maxUses')}
          hint={t('optional')}
          min={1}
          max={100000}
          error={errorFor('maxRedemptions')}
        />
        <FormField
          id="expiresOn"
          name="expiresOn"
          type="date"
          label={t('lastDay')}
          hint={t('optional')}
          error={errorFor('expiresOn')}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t('subscriptionNote')}</p>
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {t('create')}
      </Button>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {tErrors(formError)}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-success">
          {t('created')}
        </p>
      )}
    </form>
  )
}

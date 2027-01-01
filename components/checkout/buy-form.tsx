'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { startCheckout } from '@/app/actions/checkout'
import { Button } from '@/components/ui/button'

/**
 * Withdrawal waiver + buy button (spec: Security, privacy and legal; DECISIONS D23). A plain form:
 * the browser enforces the checkbox before JavaScript loads, the server checks it again.
 */
export function BuyForm({
  productId,
  cta,
  terms,
  code,
  note,
}: {
  productId: string
  cta: string
  terms?: string
  /** A checked discount code, sent along to checkout (D28). */
  code?: string
  /** One line above the button: the code's saving, or that it didn't work. */
  note?: string
}) {
  const t = useTranslations()
  const [state, action, pending] = useActionState(startCheckout, null)
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="productId" value={productId} />
      {code && <input type="hidden" name="code" value={code} />}
      {note && (
        <p className="text-center text-sm font-medium" data-testid="code-note">
          {note}
        </p>
      )}
      <label className="flex items-start gap-3 text-[13px] leading-snug">
        <input type="checkbox" name="waiver" required className="mt-0.5 size-5 shrink-0 accent-primary" />
        <span>{t('product.waiver')}</span>
      </label>
      <Button size="lg" type="submit" className="w-full" disabled={pending}>
        {pending ? t('product.toCheckout') : cta}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {terms && <>{terms} </>}
        {t.rich('product.agreeTerms', {
          terms: (chunks) => (
            <Link href="/legal/terms" className="underline underline-offset-2">
              {chunks}
            </Link>
          ),
          privacy: (chunks) => (
            <Link href="/legal/privacy" className="underline underline-offset-2">
              {chunks}
            </Link>
          ),
        })}
      </p>
      {state && !state.ok && (
        <p role="alert" className="text-center text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  )
}

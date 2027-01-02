'use client'

import { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { signInAfterCheckout } from '@/app/actions/checkout'
import { Button } from '@/components/ui/button'

const POLL_MS = 2000
const POLL_FOR_MS = 30_000

/** Re-renders the page every 2 s until the webhook has written the order, for up to 30 s (spec). */
export function WaitForOrder() {
  const t = useTranslations('checkout')
  const router = useRouter()
  const [gaveUp, setGaveUp] = useState(false)

  useEffect(() => {
    const started = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - started > POLL_FOR_MS) {
        clearInterval(timer)
        setGaveUp(true)
      } else {
        router.refresh()
      }
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [router])

  return (
    <p role="status" className="text-sm text-muted-foreground">
      {gaveUp ? t('slow') : t('unlocking')}
    </p>
  )
}

/** One tap signs the new buyer in and opens the cookbook (DECISIONS D23). */
export function CheckoutSignIn({ sessionId }: { sessionId: string }) {
  const t = useTranslations()
  const [state, action, pending] = useActionState(signInAfterCheckout, null)
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <Button size="lg" type="submit" disabled={pending}>
        {t('checkout.open')}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-destructive">
          {t(`errors.${state.error}`)}
        </p>
      )}
    </form>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { NarrowPage, PageSkeleton } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'
import { getCheckoutResult } from '@/lib/dal/orders'
import { getViewer } from '@/lib/dal/viewer'
import { CHECKOUT_SESSION_ID } from '@/lib/schemas/checkout'
import { CheckoutSignIn, WaitForOrder } from './client'

export const metadata: Metadata = { robots: { index: false } }

/**
 * After Stripe Checkout (spec: Pages, "Checkout success"). Only reads the order the webhook wrote;
 * access is never created here. While the webhook is on its way, the page refreshes for 30 seconds.
 */
export default function CheckoutSuccessPage({ searchParams }: PageProps<'/[locale]/checkout/success'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Result searchParams={searchParams} />
    </Suspense>
  )
}

async function Result({ searchParams }: Pick<PageProps<'/[locale]/checkout/success'>, 'searchParams'>) {
  const { session_id: sessionId } = await searchParams
  const t = await getTranslations('checkout')
  const valid = typeof sessionId === 'string' && CHECKOUT_SESSION_ID.test(sessionId)
  const [order, viewer] = await Promise.all([valid ? getCheckoutResult(sessionId) : null, getViewer()])

  if (!valid) {
    return (
      <NarrowPage title={t('unknownTitle')} subtitle={t('unknownBody')}>
        <Link href="/" className={buttonVariants({ size: 'lg' })}>
          {t('home')}
        </Link>
      </NarrowPage>
    )
  }
  if (!order) {
    return (
      <NarrowPage title={t('waitingTitle')} subtitle={t('waitingBody')}>
        <WaitForOrder />
      </NarrowPage>
    )
  }
  if (order.status === 'pending')
    return (
      <NarrowPage title={t('pendingTitle')} subtitle={t('pendingBody')}>
        {null}
      </NarrowPage>
    )
  if (order.status === 'failed') {
    return (
      <NarrowPage title={t('failedTitle')} subtitle={t('failedBody')}>
        <Link href="/" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
          {t('home')}
        </Link>
      </NarrowPage>
    )
  }

  const title = t('paidTitle')
  const libraryHref = order.productId ? `/library/${order.productId}` : '/library'
  const subtitle = order.productTitle ? t('paidBody', { title: order.productTitle }) : undefined
  if (viewer && viewer.id === order.buyerId) {
    return (
      <NarrowPage title={title} subtitle={subtitle}>
        <Link href={libraryHref} className={buttonVariants({ size: 'lg' })}>
          {t('open')}
        </Link>
      </NarrowPage>
    )
  }
  if (order.canSignIn) {
    return (
      <NarrowPage title={title} subtitle={subtitle}>
        <CheckoutSignIn sessionId={sessionId} />
        <p className="text-sm text-muted-foreground">{t('emailToo')}</p>
      </NarrowPage>
    )
  }
  return (
    <NarrowPage title={title} subtitle={t('checkEmail')}>
      <Link
        href={`/login?next=${encodeURIComponent(libraryHref)}`}
        className={buttonVariants({ size: 'lg', variant: 'outline' })}
      >
        {t('logIn')}
      </Link>
    </NarrowPage>
  )
}

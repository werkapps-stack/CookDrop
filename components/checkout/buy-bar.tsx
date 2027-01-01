import * as Sentry from '@sentry/nextjs'
import { headers } from 'next/headers'
import Link from 'next/link'
import { after } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { buttonVariants } from '@/components/ui/button'
import { findOffer } from '@/lib/dal/discounts'
import { hasEntitlement } from '@/lib/dal/library'
import { getBuyableProduct } from '@/lib/dal/orders'
import { countProductEvent } from '@/lib/dal/sales'
import { getViewer } from '@/lib/dal/viewer'
import { formatPrice } from '@/lib/format'
import { codeParamSchema } from '@/lib/schemas/discount'
import { priceAfterDiscount } from '@/lib/stripe/split'
import { BuyForm } from './buy-form'

/** Crawlers and link previewers (Instagram, WhatsApp, …) don't count as product views. */
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slurp|headless/i

/**
 * Sticky bar at the bottom of a product page. Reads the viewer, so it renders inside Suspense
 * while the rest of the page stays cached. Owners see their library, the creator sees the studio.
 * `terms` states how a subscription renews, right under the button. A `?code=` that works shows
 * the discounted price and goes to checkout with the form (D28). Renders count as product views.
 */
export async function BuyBar({
  productId,
  cta,
  terms,
  searchParams,
}: {
  productId: string
  cta: string
  terms?: string
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [viewer, product, t, locale, query, agent] = await Promise.all([
    getViewer(),
    getBuyableProduct(productId),
    getTranslations('product'),
    getLocale(),
    searchParams,
    headers().then((h) => h.get('user-agent') ?? ''),
  ])
  const isCreator = !!viewer && viewer.id === product?.creatorUserId
  if (product && !isCreator && !BOT.test(agent)) {
    after(() => countProductEvent(product.id, 'views').catch((error) => Sentry.captureException(error)))
  }

  let content: React.ReactNode
  if (viewer && (await hasEntitlement(viewer.id, productId))) {
    content = (
      <Link href={`/library/${productId}`} className={buttonVariants({ size: 'lg', className: 'w-full' })}>
        {t('openInLibrary')}
      </Link>
    )
  } else if (isCreator) {
    content = (
      <BarNote note={t('yourProduct')}>
        <Link
          href={`/studio/products/${productId}`}
          className={buttonVariants({ size: 'lg', variant: 'outline', className: 'w-full' })}
        >
          {t('editInStudio')}
        </Link>
      </BarNote>
    )
  } else if (!product || product.payoutStatus !== 'ready') {
    content = <DisabledBuy cta={cta} note={t('unavailable')} />
  } else {
    const code = codeParamSchema.parse(query.code)
    const offer = await findOffer(product, code)
    if (offer) {
      const was = formatPrice(product.priceCents, product.currency, locale)
      const now = formatPrice(priceAfterDiscount(product.priceCents, offer.percentOff), product.currency, locale)
      content = (
        <BuyForm
          productId={productId}
          code={offer.code}
          cta={product.interval ? cta : t('getCookbook', { price: now })}
          note={
            product.interval
              ? t('codeFirstPayment', { code: offer.code, price: now })
              : t('codeApplied', { code: offer.code, percent: offer.percentOff, was })
          }
          terms={terms}
        />
      )
    } else {
      const note = query.code ? t('codeNotValid') : undefined
      content = <BuyForm productId={productId} cta={cta} note={note} terms={terms} />
    }
  }
  return <BarFrame>{content}</BarFrame>
}

/** Same height as the real bar, so nothing jumps when it streams in. */
export function BuyBarSkeleton({ cta }: { cta: string }) {
  return (
    <BarFrame>
      <DisabledBuy cta={cta} note={' '} />
    </BarFrame>
  )
}

function BarFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
      <div className="mx-auto max-w-3xl">{children}</div>
    </div>
  )
}

function BarNote({ note, children }: { note: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      {children}
      <p className="text-center text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function DisabledBuy({ cta, note }: { cta: string; note: string }) {
  return (
    <BarNote note={note}>
      <button type="button" disabled className={buttonVariants({ size: 'lg', className: 'w-full' })}>
        {cta}
      </button>
    </BarNote>
  )
}

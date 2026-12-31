import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { buttonVariants } from '@/components/ui/button'
import { hasEntitlement } from '@/lib/dal/library'
import { getBuyableProduct } from '@/lib/dal/orders'
import { getViewer } from '@/lib/dal/viewer'
import { BuyForm } from './buy-form'

/**
 * Sticky bar at the bottom of a product page. Reads the viewer, so it renders inside Suspense
 * while the rest of the page stays cached. Owners see their library, the creator sees the studio.
 * `terms` states how a subscription renews, right under the button.
 */
export async function BuyBar({ productId, cta, terms }: { productId: string; cta: string; terms?: string }) {
  const [viewer, product, t] = await Promise.all([
    getViewer(),
    getBuyableProduct(productId),
    getTranslations('product'),
  ])

  let content: React.ReactNode
  if (viewer && (await hasEntitlement(viewer.id, productId))) {
    content = (
      <Link href={`/library/${productId}`} className={buttonVariants({ size: 'lg', className: 'w-full' })}>
        {t('openInLibrary')}
      </Link>
    )
  } else if (viewer && viewer.id === product?.creatorUserId) {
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
    content = <BuyForm productId={productId} cta={cta} terms={terms} />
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

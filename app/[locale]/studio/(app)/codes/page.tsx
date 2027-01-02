import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getFormatter, getTranslations } from 'next-intl/server'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { ShareLink } from '@/components/share-link'
import { Button } from '@/components/ui/button'
import { TIME_ZONE } from '@/lib/config'
import { requireCreator } from '@/lib/dal/creators'
import { listOwnCodes } from '@/lib/dal/discounts'
import { listOwnProducts } from '@/lib/dal/products'
import { productUrl } from '@/lib/links'
import { cn } from '@/lib/utils'
import { deactivateCodeAction } from './actions'
import { CodeForm } from './code-form'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('codes'))('title') }
}

export default function CodesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Codes />
    </Suspense>
  )
}

/** Discount codes (spec: "Discount codes"; DECISIONS D28). */
async function Codes() {
  const { creator } = await requireCreator('/studio/codes')
  const [t, format, codes, products] = await Promise.all([
    getTranslations('codes'),
    getFormatter(),
    listOwnCodes(creator),
    listOwnProducts(creator),
  ])
  const choosable = products.filter((p) => p.status !== 'archived')

  return (
    <StudioPage>
      <PageHeader title={t('title')} />
      <p className="text-muted-foreground">{t('intro')}</p>
      {codes.length > 0 && (
        <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card" aria-label={t('title')}>
          {codes.map((c) => (
            <li key={c.id} className={cn('flex flex-col gap-2 p-4', !c.active && 'opacity-60')}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-lg font-semibold">{c.code}</p>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-medium',
                    c.active ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {c.active ? t('active') : t('stopped')}
                </span>
              </div>
              <p className="text-sm">
                {t('summary', { percent: c.percentOff, product: c.productTitle ?? t('allProducts') })}
              </p>
              <p className="text-xs text-muted-foreground">
                {c.maxRedemptions ? t('usesOf', { uses: c.uses, max: c.maxRedemptions }) : t('uses', { uses: c.uses })}
                {c.expiresAt && (
                  <>
                    {' '}
                    · {t('until', { date: format.dateTime(c.expiresAt, { dateStyle: 'medium', timeZone: TIME_ZONE }) })}
                  </>
                )}
              </p>
              {c.active && (
                <div className="flex flex-wrap items-center gap-2">
                  {c.productSlug ? (
                    <ShareLink
                      url={`${productUrl(creator.handle, c.productSlug)}?code=${c.code}`}
                      title={c.code}
                      compact
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('linkHint', { code: c.code })}</p>
                  )}
                  <form action={deactivateCodeAction} className="ml-auto">
                    <input type="hidden" name="id" value={c.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      {t('stop')}
                    </Button>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <CodeForm products={choosable.map((p) => ({ id: p.id, title: p.title }))} />
    </StudioPage>
  )
}

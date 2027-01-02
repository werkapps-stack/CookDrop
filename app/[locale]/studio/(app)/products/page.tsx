import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { EmptyState, PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { ShareLink } from '@/components/share-link'
import { buttonVariants } from '@/components/ui/button'
import { requireCreator } from '@/lib/dal/creators'
import { productUrl } from '@/lib/links'
import { listOwnProducts } from '@/lib/dal/products'
import { formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('products'))('title') }
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Products />
    </Suspense>
  )
}

const statusStyle = {
  published: 'bg-success/10 text-success',
  draft: 'bg-muted text-muted-foreground',
  archived: 'bg-muted text-muted-foreground line-through',
} as const

async function Products() {
  const { creator } = await requireCreator('/studio/products')
  const locale = await getLocale()
  const [t, tCommon, tEditor, list] = await Promise.all([
    getTranslations('products'),
    getTranslations('common'),
    getTranslations('productEditor'),
    listOwnProducts(creator),
  ])
  const newButton = (
    <Link href="/studio/products/new" className={buttonVariants()}>
      {tCommon('new')}
    </Link>
  )
  const headerActions = (
    <div className="flex items-center gap-2">
      <Link href="/studio/codes" className={buttonVariants({ variant: 'ghost' })}>
        {t('codes')}
      </Link>
      {newButton}
    </div>
  )

  return (
    <StudioPage>
      <PageHeader title={t('title')} action={headerActions} />
      {list.length === 0 ? (
        <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={newButton} />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-2 pr-3">
              <Link
                href={`/studio/products/${p.id}`}
                className="flex min-w-0 flex-1 items-center gap-4 p-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <RecipePhoto path={p.coverPath} alt="" aspect="1/1" sizes="56px" className="w-14 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {tEditor(p.type)} · {formatPrice(p.priceCents, p.currency, locale)} ·{' '}
                    {t('recipes', { count: p.recipeCount })}
                  </p>
                </div>
                <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', statusStyle[p.status])}>
                  {tCommon(p.status)}
                </span>
              </Link>
              {p.status === 'published' && (
                <ShareLink url={productUrl(creator.handle, p.slug)} title={p.title} compact />
              )}
            </li>
          ))}
        </ul>
      )}
    </StudioPage>
  )
}

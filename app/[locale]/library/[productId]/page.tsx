import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { Download } from 'lucide-react'
import { z } from 'zod'
import { PageSkeleton } from '@/components/page-shell'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { buttonVariants } from '@/components/ui/button'
import { ReviewForm } from '@/components/reviews/review-form'
import { Brand } from '@/components/storefront/brand'
import { RecipeGrid } from '@/components/vault/recipe-grid'
import { RecipeSearch } from '@/components/vault/recipe-search'
import { getLibraryProduct, searchRecipes } from '@/lib/dal/library'
import { getReviewState } from '@/lib/dal/reviews'
import { requireViewer } from '@/lib/dal/viewer'
import { parseSearchFilters } from '@/lib/schemas/search'
import { LibraryHeader } from '../header'

type Props = PageProps<'/[locale]/library/[productId]'>

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('library'))('title'), robots: { index: false } }
}

export default function LibraryProductPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LibraryProduct params={params} searchParams={searchParams} />
    </Suspense>
  )
}

/** One owned cookbook: search, filters and its recipes, each opening in full. */
async function LibraryProduct({ params, searchParams }: Props) {
  const { productId } = await params
  const viewer = await requireViewer(`/library/${encodeURIComponent(productId)}`)
  const product = z.uuid().safeParse(productId).success ? await getLibraryProduct(viewer.id, productId) : null
  if (!product) notFound()
  const [found, reviewState, t] = await Promise.all([
    searchRecipes(viewer.id, parseSearchFilters(await searchParams), product.id),
    getReviewState(viewer.id, product.id),
    getTranslations(),
  ])

  return (
    <>
      <LibraryHeader />
      <Brand color={product.brandColor}>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 pb-24 sm:px-4 sm:pt-6 md:pb-12">
          <header className="flex flex-col gap-3">
            <RecipePhoto
              path={product.coverPath}
              alt=""
              aspect="16/9"
              priority
              sizes="(min-width: 768px) 768px, 100vw"
              className="sm:rounded-xl"
            />
            <div className="flex flex-col gap-1 px-4 sm:px-0">
              <h1 className="text-[28px] leading-tight">{product.title}</h1>
              <p className="text-sm text-muted-foreground">{t('product.by', { name: product.creatorName })}</p>
              {found.total > 0 && (
                // A plain link: the browser downloads the file; no client code needed.
                <a
                  href={`/api/pdf/${product.id}`}
                  download
                  className={buttonVariants({ variant: 'secondary', className: 'mt-2 self-start' })}
                  aria-describedby="pdf-hint"
                >
                  <Download aria-hidden="true" />
                  {t('pdf.download')}
                </a>
              )}
              {found.total > 0 && (
                <p id="pdf-hint" className="text-sm text-muted-foreground">
                  {t('pdf.downloadHint')}
                </p>
              )}
            </div>
          </header>
          <div className="flex flex-col gap-6 px-4 sm:px-0">
            {found.total > 1 && <RecipeSearch diets={found.diets} tags={found.tags} />}
            <RecipeGrid recipes={found.results} />
            {reviewState.canReview ? (
              <ReviewForm productId={product.id} review={reviewState.review} />
            ) : (
              reviewState.needed > 0 && (
                <p className="text-sm text-muted-foreground">
                  {t('reviews.openFirst', { needed: reviewState.needed, opened: reviewState.opened })}
                </p>
              )
            )}
          </div>
        </main>
      </Brand>
    </>
  )
}

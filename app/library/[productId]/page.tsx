import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { z } from 'zod'
import { PageSkeleton } from '@/components/page-shell'
import { RecipeCard } from '@/components/recipe/recipe-card'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { Brand } from '@/components/storefront/brand'
import { getLibraryProduct } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'
import { LibraryHeader } from '../header'

type Props = PageProps<'/library/[productId]'>

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('library'))('title'), robots: { index: false } }
}

export default function LibraryProductPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <LibraryProduct params={params} />
    </Suspense>
  )
}

/** One owned cookbook: its recipes, each opening in full. */
async function LibraryProduct({ params }: Pick<Props, 'params'>) {
  const { productId } = await params
  const viewer = await requireViewer(`/library/${encodeURIComponent(productId)}`)
  const data = z.uuid().safeParse(productId).success ? await getLibraryProduct(viewer.id, productId) : null
  if (!data) notFound()
  const t = await getTranslations()
  const { product, recipes } = data

  return (
    <>
      <LibraryHeader />
      <Brand color={product.brandColor}>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 pb-12 sm:px-4 sm:pt-6">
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
            </div>
          </header>
          <ul className="grid grid-cols-2 gap-4 px-4 sm:grid-cols-3 sm:px-0">
            {recipes.map((r) => (
              <li key={r.id}>
                <RecipeCard recipe={r} href={`/r/${r.id}`} />
              </li>
            ))}
          </ul>
        </main>
      </Brand>
    </>
  )
}

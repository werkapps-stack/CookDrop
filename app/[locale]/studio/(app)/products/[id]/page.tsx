import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { requireCreator } from '@/lib/dal/creators'
import { getOwnProduct } from '@/lib/dal/products'
import { listOwnRecipes } from '@/lib/dal/recipes'
import { ProductEditor } from '../product-editor'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('products'))('title') }
}

export default function ProductEditorPage({ params }: PageProps<'/[locale]/studio/products/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Editor params={params} />
    </Suspense>
  )
}

async function Editor({ params }: Pick<PageProps<'/[locale]/studio/products/[id]'>, 'params'>) {
  const { id } = await params
  const { creator } = await requireCreator(`/studio/products/${id}`)
  const [product, recipes] = await Promise.all([
    /^[0-9a-f-]{36}$/i.test(id) ? getOwnProduct(creator, id) : null,
    listOwnRecipes(creator),
  ])
  if (!product) notFound()

  return (
    <StudioPage>
      <PageHeader title={product.title} />
      <ProductEditor
        id={product.id}
        status={product.status}
        handle={creator.handle}
        recipes={recipes}
        initial={{
          type: product.type,
          title: product.title,
          slug: product.slug,
          description: product.description ?? '',
          coverPath: product.coverPath,
          priceCents: product.priceCents,
          interval: product.interval,
          recipes: product.recipes,
        }}
      />
    </StudioPage>
  )
}

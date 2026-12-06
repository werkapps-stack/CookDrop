import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { requireCreator } from '@/lib/dal/creators'
import { listOwnRecipes } from '@/lib/dal/recipes'
import { ProductEditor } from '../product-editor'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('productEditor'))('create') }
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <NewProduct />
    </Suspense>
  )
}

async function NewProduct() {
  const { creator } = await requireCreator('/studio/products/new')
  const [t, recipes] = await Promise.all([getTranslations('productEditor'), listOwnRecipes(creator)])
  return (
    <StudioPage>
      <PageHeader title={t('create')} />
      <ProductEditor
        id={null}
        status="draft"
        handle={creator.handle}
        recipes={recipes}
        initial={{
          type: 'cookbook',
          title: '',
          slug: '',
          description: '',
          coverPath: null,
          priceCents: 1900,
          interval: null,
          recipes: [],
        }}
      />
    </StudioPage>
  )
}

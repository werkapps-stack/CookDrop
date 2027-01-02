import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LibraryHeader } from '@/app/[locale]/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { RecipeGrid } from '@/components/vault/recipe-grid'
import { RecipeSearch } from '@/components/vault/recipe-search'
import { searchRecipes } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'
import { parseSearchFilters } from '@/lib/schemas/search'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('search'))('title'), robots: { index: false } }
}

export default function SearchPage({ searchParams }: PageProps<'/[locale]/search'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchContent searchParams={searchParams} />
    </Suspense>
  )
}

/** Every recipe the buyer owns, across cookbooks and vaults. */
async function SearchContent({ searchParams }: Pick<PageProps<'/[locale]/search'>, 'searchParams'>) {
  const viewer = await requireViewer('/search')
  const filters = parseSearchFilters(await searchParams)
  const [found, t] = await Promise.all([searchRecipes(viewer.id, filters), getTranslations('search')])
  return (
    <>
      <LibraryHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-12">
        <h1 className="text-2xl">{t('title')}</h1>
        {found.total === 0 ? (
          <p className="text-muted-foreground">{t('nothingOwned')}</p>
        ) : (
          <>
            <RecipeSearch diets={found.diets} tags={found.tags} />
            <RecipeGrid recipes={found.results} />
          </>
        )}
      </main>
    </>
  )
}

import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getFormatter, getTranslations } from 'next-intl/server'
import { EmptyState, PageHeader, StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { ShareLink } from '@/components/share-link'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requireCreator } from '@/lib/dal/creators'
import { recipeUrl } from '@/lib/links'
import { listOwnRecipes } from '@/lib/dal/recipes'
import { cn } from '@/lib/utils'
import { createRecipeAction } from '../../actions'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('recipes'))('title') }
}

export default function RecipesPage({ searchParams }: PageProps<'/[locale]/studio/recipes'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Recipes searchParams={searchParams} />
    </Suspense>
  )
}

async function Recipes({ searchParams }: Pick<PageProps<'/[locale]/studio/recipes'>, 'searchParams'>) {
  const { creator } = await requireCreator('/studio/recipes')
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q.slice(0, 100) : ''
  const status = params.status === 'published' || params.status === 'draft' ? params.status : undefined
  const [t, tCommon, format, list] = await Promise.all([
    getTranslations('recipes'),
    getTranslations('common'),
    getFormatter(),
    listOwnRecipes(creator, { q, status }),
  ])
  const filtered = Boolean(q || status)
  const offStorefront = list.some((r) => r.isPublished && !r.liveProductSlug)

  const newButton = (
    <form action={createRecipeAction}>
      <button type="submit" className={buttonVariants()}>
        {tCommon('new')}
      </button>
    </form>
  )

  return (
    <StudioPage>
      <PageHeader title={t('title')} action={newButton} />
      {offStorefront && (
        <div className="flex flex-col gap-3 rounded-xl bg-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">{t('storefrontHint')}</p>
          <Link href="/studio/products/new" className={cn(buttonVariants({ variant: 'outline' }), 'shrink-0')}>
            {t('storefrontHintAction')}
          </Link>
        </div>
      )}
      <form role="search" className="flex flex-col gap-3 sm:flex-row">
        <label htmlFor="q" className="sr-only">
          {tCommon('search')}
        </label>
        <Input id="q" name="q" type="search" defaultValue={q} placeholder={t('searchPlaceholder')} />
        <div className="flex gap-2" role="group" aria-label="Status">
          {([undefined, 'published', 'draft'] as const).map((s) => (
            <Link
              key={s ?? 'all'}
              href={{ query: { ...(q && { q }), ...(s && { status: s }) } }}
              aria-current={status === s ? 'true' : undefined}
              className={cn(buttonVariants({ variant: status === s ? 'default' : 'outline', size: 'sm' }), 'h-11')}
            >
              {s ? tCommon(s) : tCommon('all')}
            </Link>
          ))}
        </div>
      </form>

      {list.length === 0 ? (
        filtered ? (
          <p className="text-muted-foreground">{t('noResults')}</p>
        ) : (
          <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={newButton} />
        )
      ) : (
        <ul className="flex flex-col divide-y rounded-xl bg-card shadow-card">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-2 pr-3">
              <Link
                href={`/studio/recipes/${r.id}`}
                className="flex min-w-0 flex-1 items-center gap-4 p-3 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <RecipePhoto path={r.photoPath} alt="" aspect="1/1" sizes="56px" className="w-14 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{r.title || t('untitled')}</p>
                  <p className="text-xs text-muted-foreground">
                    {t('updated', { date: format.relativeTime(r.updatedAt) })}
                    {r.isPublished && !r.liveProductSlug && ` · ${t('notOnStorefront')}`}
                  </p>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-medium',
                    r.isPublished ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {r.isPublished ? tCommon('published') : tCommon('draft')}
                </span>
              </Link>
              {r.isPublished && r.liveProductSlug && (
                <ShareLink url={recipeUrl(creator.handle, r.liveProductSlug, r.slug)} title={r.title} compact />
              )}
            </li>
          ))}
        </ul>
      )}
    </StudioPage>
  )
}

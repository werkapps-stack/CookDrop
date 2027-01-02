import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { PageSkeleton } from '@/components/page-shell'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { RecipeRow } from '@/components/vault/recipe-grid'
import { listFavorites, listLibrary, listRecentlyOpened } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'
import { LibraryHeader } from './header'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('library'))('title') }
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Library />
    </Suspense>
  )
}

/** Spec: "Recently cooked", "Favourites", then every cookbook the buyer owns, newest first. */
async function Library() {
  const viewer = await requireViewer('/library')
  const [items, recent, favourites, t] = await Promise.all([
    listLibrary(viewer.id),
    listRecentlyOpened(viewer.id),
    listFavorites(viewer.id),
    getTranslations('library'),
  ])
  return (
    <>
      <LibraryHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-12">
        <h1 className="text-2xl">{t('title')}</h1>
        <RecipeRow title={t('recent')} recipes={recent} />
        <RecipeRow title={t('favourites')} recipes={favourites} />
        {items.length === 0 ? (
          <section className="rounded-xl bg-card p-8 text-center shadow-card">
            <h2 className="text-xl">{t('emptyTitle')}</h2>
            <p className="mt-2 text-muted-foreground">{t('emptyBody')}</p>
          </section>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {items.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/library/${p.id}`}
                  className="flex flex-col overflow-hidden rounded-xl bg-card shadow-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <RecipePhoto path={p.coverPath} alt="" aspect="16/9" sizes="(min-width: 640px) 384px, 100vw" />
                  <div className="flex flex-col gap-1 p-4">
                    <h2 className="text-lg leading-tight">{p.title}</h2>
                    <p className="text-sm text-muted-foreground">
                      {t('byCount', { name: p.creatorName, count: p.recipeCount })}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  )
}

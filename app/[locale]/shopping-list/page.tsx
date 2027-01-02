import { Suspense } from 'react'
import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LibraryHeader } from '@/app/[locale]/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { ShoppingList } from '@/components/vault/shopping-list'
import { listShoppingItems } from '@/lib/dal/shopping-list'
import { requireViewer } from '@/lib/dal/viewer'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('shoppingList'))('title'), robots: { index: false } }
}

export default function ShoppingListPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ShoppingListContent />
    </Suspense>
  )
}

/** Spec: one combined list, grouped by aisle, saved on the server so it syncs across devices. */
async function ShoppingListContent() {
  const viewer = await requireViewer('/shopping-list')
  const [items, t] = await Promise.all([listShoppingItems(viewer.id), getTranslations('shoppingList')])
  return (
    <>
      <LibraryHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 pt-6 pb-24 md:pb-12">
        <h1 className="text-2xl">{t('title')}</h1>
        <ShoppingList items={items} />
      </main>
    </>
  )
}

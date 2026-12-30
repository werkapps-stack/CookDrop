import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { LibraryHeader } from '@/app/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { RecipeView } from '@/components/recipe/recipe-view'
import { buttonVariants } from '@/components/ui/button'
import { Brand } from '@/components/storefront/brand'
import { getRecipeForUser } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'

type Props = PageProps<'/r/[recipeId]'>

export const metadata: Metadata = { robots: { index: false } }

export default function FullRecipePage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FullRecipe params={params} />
    </Suspense>
  )
}

/** A bought (or own) recipe in full. M5 adds the servings scaler, units and cook mode. */
async function FullRecipe({ params }: Pick<Props, 'params'>) {
  const { recipeId } = await params
  const viewer = await requireViewer(`/r/${encodeURIComponent(recipeId)}`)
  const recipe = z.uuid().safeParse(recipeId).success ? await getRecipeForUser(viewer.id, recipeId) : null
  if (!recipe) notFound()
  const t = await getTranslations('library')

  return (
    <>
      <LibraryHeader />
      <Brand color={recipe.brandColor}>
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4 pb-12">
          <Link href="/library" className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'self-start' })}>
            <ArrowLeft aria-hidden />
            {t('back')}
          </Link>
          <RecipeView recipe={recipe} />
        </main>
      </Brand>
    </>
  )
}

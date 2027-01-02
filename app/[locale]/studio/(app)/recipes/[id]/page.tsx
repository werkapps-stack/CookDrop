import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { StudioPage } from '@/components/page-header'
import { PageSkeleton } from '@/components/page-shell'
import { aiImportAvailable } from '@/lib/ai/recipe-import'
import { requireCreator } from '@/lib/dal/creators'
import { getOwnRecipe } from '@/lib/dal/recipes'
import type { RecipeInput } from '@/lib/schemas/recipe'
import { RecipeEditor } from './recipe-editor'

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('recipes'))('title') }
}

export default function RecipeEditorPage({ params }: PageProps<'/[locale]/studio/recipes/[id]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Editor params={params} />
    </Suspense>
  )
}

async function Editor({ params }: Pick<PageProps<'/[locale]/studio/recipes/[id]'>, 'params'>) {
  const { id } = await params
  const { creator } = await requireCreator(`/studio/recipes/${id}`)
  const recipe = /^[0-9a-f-]{36}$/i.test(id) ? await getOwnRecipe(creator, id) : null
  if (!recipe) notFound()

  const initial: RecipeInput = {
    title: recipe.title,
    description: recipe.description ?? '',
    photoPath: recipe.photoPath,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    nutrition: recipe.nutrition,
    tags: recipe.tags,
    diets: recipe.diets as RecipeInput['diets'],
    reelUrl: recipe.reelUrl ?? '',
    isPublished: recipe.isPublished,
  }
  return (
    <StudioPage wide>
      <RecipeEditor id={recipe.id} initial={initial} importEnabled={aiImportAvailable()} />
    </StudioPage>
  )
}

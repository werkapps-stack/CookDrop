import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { PageSkeleton } from '@/components/page-shell'
import { Brand } from '@/components/storefront/brand'
import { CookMode } from '@/components/vault/cook-mode'
import { getRecipeForUser } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'

type Props = PageProps<'/[locale]/r/[recipeId]/cook'>

export const metadata: Metadata = { robots: { index: false } }

export default function CookPage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Cook params={params} />
    </Suspense>
  )
}

/** Cook mode: same access as the recipe page. */
async function Cook({ params }: Pick<Props, 'params'>) {
  const { recipeId } = await params
  const viewer = await requireViewer(`/r/${encodeURIComponent(recipeId)}/cook`)
  const recipe = z.uuid().safeParse(recipeId).success ? await getRecipeForUser(viewer.id, recipeId) : null
  if (!recipe) notFound()
  const { id, title, servings, ingredients, steps, brandColor } = recipe
  return (
    <Brand color={brandColor}>
      <CookMode recipe={{ id, title, servings, ingredients, steps }} />
    </Brand>
  )
}

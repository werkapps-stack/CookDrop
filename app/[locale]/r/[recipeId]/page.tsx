import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { after } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { ArrowLeft } from 'lucide-react'
import { z } from 'zod'
import { LibraryHeader } from '@/app/[locale]/library/header'
import { PageSkeleton } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'
import { Brand } from '@/components/storefront/brand'
import { VaultRecipe } from '@/components/vault/vault-recipe'
import { getRecipeForUser, recordOpen } from '@/lib/dal/library'
import { requireViewer } from '@/lib/dal/viewer'

type Props = PageProps<'/[locale]/r/[recipeId]'>

export const metadata: Metadata = { robots: { index: false } }

export default function FullRecipePage({ params }: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FullRecipe params={params} />
    </Suspense>
  )
}

/** A bought (or own) recipe in full, with the scaler, units, shopping list and cook mode. */
async function FullRecipe({ params }: Pick<Props, 'params'>) {
  const { recipeId } = await params
  const viewer = await requireViewer(`/r/${encodeURIComponent(recipeId)}`)
  const recipe = z.uuid().safeParse(recipeId).success ? await getRecipeForUser(viewer.id, recipeId) : null
  if (!recipe) notFound()
  // Opens count toward refunds and "Recently cooked"; the creator reading their own recipe doesn't.
  if (!recipe.isOwner) after(() => recordOpen(viewer.id, recipe.id))
  const t = await getTranslations('library')

  return (
    <>
      <LibraryHeader />
      <Brand color={recipe.brandColor}>
        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4 pb-24 md:pb-12">
          <Link href="/library" className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'self-start' })}>
            <ArrowLeft aria-hidden />
            {t('back')}
          </Link>
          <VaultRecipe recipe={recipe} />
        </main>
      </Brand>
    </>
  )
}

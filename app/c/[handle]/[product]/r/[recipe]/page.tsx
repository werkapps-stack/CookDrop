import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ArrowLeft } from 'lucide-react'
import { RecipeView } from '@/components/recipe/recipe-view'
import { buttonVariants } from '@/components/ui/button'
import { Brand, PublicSkeleton } from '@/components/storefront/brand'
import { assetUrl } from '@/lib/assets'
import { decodeParam, previewData } from '../../../../data'

type Props = PageProps<'/c/[handle]/[product]/r/[recipe]'>

async function load(params: Props['params']) {
  const { handle, product, recipe } = await params
  return previewData(decodeParam(handle), decodeParam(product), decodeParam(recipe))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load(params)
  if (!data) return { title: (await getTranslations('product'))('notFoundTitle'), robots: { index: false } }
  const image = assetUrl(data.recipe.photoPath)
  return {
    title: data.recipe.title,
    description: data.recipe.description ?? undefined,
    openGraph: { images: image ? [image] : undefined },
  }
}

export default function PreviewPage({ params }: Props) {
  return (
    <Suspense fallback={<PublicSkeleton />}>
      <Preview params={params} />
    </Suspense>
  )
}

async function Preview({ params }: Pick<Props, 'params'>) {
  const { handle, product } = await params
  const data = await load(params)
  if (!data) notFound()
  const t = await getTranslations('recipe')
  const productHref = `/@${decodeParam(handle)}/${decodeParam(product)}`

  return (
    <Brand color={data.brandColor}>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4 pb-12">
        <Link href={productHref} className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'self-start' })}>
          <ArrowLeft aria-hidden />
          {t('fromProduct', { title: data.productTitle })}
        </Link>
        <RecipeView recipe={data.recipe} />
        <aside className="flex flex-col items-center gap-3 rounded-xl bg-card p-6 text-center shadow-card">
          <p className="font-serif text-xl">{data.productTitle}</p>
          <Link href={productHref} className={buttonVariants({ size: 'lg' })}>
            {t('getFull')}
          </Link>
        </aside>
      </main>
    </Brand>
  )
}

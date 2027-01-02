import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { LegalLinks } from '@/components/legal-links'
import { ArrowLeft } from 'lucide-react'
import { RecipeTeaser } from '@/components/recipe/recipe-teaser'
import { RecipeView } from '@/components/recipe/recipe-view'
import { buttonVariants } from '@/components/ui/button'
import { Brand, PublicSkeleton } from '@/components/storefront/brand'
import { assetUrl } from '@/lib/assets'
import { formatPrice } from '@/lib/format'
import { decodeParam, previewData, teaserData } from '../../../../data'

type Props = PageProps<'/[locale]/c/[handle]/[product]/r/[recipe]'>

/**
 * One recipe of a cookbook: the full recipe when it's a free preview, otherwise a teaser that
 * sells the cookbook. This is the link creators post with a reel (DECISIONS D22).
 */
async function load(params: Props['params']) {
  const { handle, product, recipe } = await params
  const keys = [decodeParam(handle), decodeParam(product), decodeParam(recipe)] as const
  const preview = await previewData(...keys)
  if (preview) return { preview, teaser: null }
  const teaser = await teaserData(...keys)
  return teaser ? { preview: null, teaser } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load(params)
  if (!data) return { title: (await getTranslations('product'))('notFoundTitle'), robots: { index: false } }
  const recipe = data.preview?.recipe ?? data.teaser!.recipe
  const image = assetUrl(recipe.photoPath)
  return {
    title: recipe.title,
    description: recipe.description ?? undefined,
    openGraph: { images: image ? [image] : undefined },
  }
}

export default function RecipePage({ params }: Props) {
  return (
    <Suspense fallback={<PublicSkeleton />}>
      <RecipeContent params={params} />
    </Suspense>
  )
}

async function RecipeContent({ params }: Pick<Props, 'params'>) {
  const { handle, product, recipe } = await params
  const data = await load(params)
  if (!data) notFound()
  const [t, tStorefront, locale] = await Promise.all([
    getTranslations('recipe'),
    getTranslations('storefront'),
    getLocale(),
  ])
  const productHref = `/@${decodeParam(handle)}/${decodeParam(product)}`
  const productTitle = data.preview?.productTitle ?? data.teaser!.product.title

  return (
    <Brand color={data.preview?.brandColor ?? data.teaser!.brandColor}>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-4 pb-12">
        <Link href={productHref} className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'self-start' })}>
          <ArrowLeft aria-hidden />
          {t('fromProduct', { title: productTitle })}
        </Link>
        {data.preview ? (
          <>
            <RecipeView recipe={data.preview.recipe} />
            <aside className="flex flex-col items-center gap-3 rounded-xl bg-card p-6 text-center shadow-card">
              <p className="font-serif text-xl">{productTitle}</p>
              <Link href={productHref} className={buttonVariants({ size: 'lg' })}>
                {t('getFull')}
              </Link>
            </aside>
          </>
        ) : (
          <RecipeTeaser
            recipe={data.teaser!.recipe}
            productTitle={productTitle}
            href={productHref}
            cta={unlockLabel(data.teaser!.product, locale, t, tStorefront)}
          />
        )}
        <footer className="mt-6 border-t pt-6">
          <LegalLinks reportPath={`${productHref}/r/${decodeParam(recipe)}`} />
        </footer>
      </main>
    </Brand>
  )
}

type Translate = Awaited<ReturnType<typeof getTranslations>>

function unlockLabel(
  product: { title: string; type: string; interval: string | null; priceCents: number; currency: string },
  locale: string,
  t: Translate,
  tStorefront: Translate,
) {
  const price = formatPrice(product.priceCents, product.currency, locale)
  if (product.type !== 'subscription') return t('unlock', { title: product.title, price })
  return t('unlockJoin', {
    title: product.title,
    price: product.interval ? tStorefront('perInterval', { price, interval: product.interval }) : price,
  })
}

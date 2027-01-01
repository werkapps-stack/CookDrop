import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { RecipeCard } from '@/components/recipe/recipe-card'
import { Brand, PublicSkeleton } from '@/components/storefront/brand'
import { CreatorHeader } from '@/components/storefront/creator-header'
import { ProductCard } from '@/components/storefront/product-card'
import { assetUrl } from '@/lib/assets'
import { LegalLinks } from '@/components/legal-links'
import { Logo } from '@/components/logo'
import { APP_NAME } from '@/lib/config'
import { decodeParam, storefrontData } from '../data'

export async function generateMetadata({ params }: PageProps<'/c/[handle]'>): Promise<Metadata> {
  const data = await storefrontData(decodeParam((await params).handle))
  if (!data) return { title: (await getTranslations('storefront'))('notFoundTitle'), robots: { index: false } }
  const { creator } = data
  const image = assetUrl(creator.coverPath ?? creator.avatarPath)
  return {
    title: `${creator.displayName} (@${creator.handle})`,
    description: creator.bio ?? undefined,
    alternates: { canonical: `/@${creator.handle}` },
    openGraph: { images: image ? [image] : undefined },
  }
}

export default function StorefrontPage({ params }: PageProps<'/c/[handle]'>) {
  return (
    <Suspense fallback={<PublicSkeleton />}>
      <Storefront params={params} />
    </Suspense>
  )
}

async function Storefront({ params }: Pick<PageProps<'/c/[handle]'>, 'params'>) {
  const data = await storefrontData(decodeParam((await params).handle))
  if (!data) notFound()
  const { creator, products, freeRecipes } = data
  const t = await getTranslations('storefront')
  const base = `/@${creator.handle}`

  return (
    <Brand color={creator.brandColor}>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 pb-12">
        <CreatorHeader creator={creator} />

        <section aria-labelledby="products-heading" className="flex flex-col gap-4 px-4">
          <h2 id="products-heading" className="text-xl">
            {t('products')}
          </h2>
          {products.length === 0 ? (
            <p className="text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {products.map((p) => (
                <li key={p.id}>
                  <ProductCard product={p} href={`${base}/${p.slug}`} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {freeRecipes.length > 0 && (
          <section aria-labelledby="free-heading" className="flex flex-col gap-4 px-4">
            <h2 id="free-heading" className="text-xl">
              {t('freeRecipes')}
            </h2>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {freeRecipes.map((r) => (
                <li key={r.id}>
                  <RecipeCard recipe={r} href={`${base}/${r.productSlug}/r/${r.slug}`} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <footer className="flex flex-col items-center gap-3 border-t px-4 py-6 text-center text-sm text-muted-foreground">
        <Link
          href="/"
          aria-label={t('madeWith', { app: APP_NAME })}
          className="inline-flex items-center gap-2 rounded-md px-1 py-1 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {t('madeWithLabel')}
          <Logo small className="text-[18px] text-foreground" />
        </Link>
        <LegalLinks reportPath={`/@${creator.handle}`} />
      </footer>
    </Brand>
  )
}

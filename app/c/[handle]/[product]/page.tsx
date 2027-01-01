import { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { LegalLinks } from '@/components/legal-links'
import { Clock, FileDown, Smartphone, UtensilsCrossed } from 'lucide-react'
import { RecipeCard } from '@/components/recipe/recipe-card'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { ReviewList } from '@/components/reviews/review-list'
import { BuyBar, BuyBarSkeleton } from '@/components/checkout/buy-bar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Brand, PublicSkeleton } from '@/components/storefront/brand'
import { assetUrl } from '@/lib/assets'
import { formatDuration, formatPrice, totalMinutes } from '@/lib/format'
import { decodeParam, productData, reviewsData } from '../../data'

type Props = PageProps<'/c/[handle]/[product]'>

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, product } = await params
  const data = await productData(decodeParam(handle), decodeParam(product))
  if (!data) return { title: (await getTranslations('product'))('notFoundTitle'), robots: { index: false } }
  const image = assetUrl(data.product.coverPath)
  return {
    title: `${data.product.title} · ${data.creator.displayName}`,
    description: data.product.description ?? undefined,
    alternates: { canonical: `/@${data.creator.handle}/${data.product.slug}` },
    openGraph: { images: image ? [image] : undefined },
  }
}

export default function ProductPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PublicSkeleton />}>
      <Product params={params} searchParams={searchParams} />
    </Suspense>
  )
}

const FAQ = ['Refund', 'Access', 'Pdf', 'Cancel'] as const

async function Product({ params, searchParams }: Pick<Props, 'params' | 'searchParams'>) {
  const { handle, product: slug } = await params
  const data = await productData(decodeParam(handle), decodeParam(slug))
  if (!data) notFound()
  const { creator, product, recipes } = data
  const [t, tUnits, tStorefront, locale, reviews] = await Promise.all([
    getTranslations('product'),
    getTranslations('units'),
    getTranslations('storefront'),
    getLocale(),
    reviewsData(product.id),
  ])

  const base = `/@${creator.handle}`
  const price = formatPrice(product.priceCents, product.currency, locale)
  const priceLabel = product.interval ? tStorefront('perInterval', { price, interval: product.interval }) : price
  const cta = product.type === 'subscription' ? t('join', { price: priceLabel }) : t('getCookbook', { price })
  const minutes = recipes.map((r) => totalMinutes(r.prepMinutes, r.cookMinutes)).filter((m): m is number => !!m)
  const [min, max] = [Math.min(...minutes), Math.max(...minutes)]
  const time =
    minutes.length === 0
      ? null
      : min === max
        ? t('timeSingle', { time: formatDuration(min, tUnits) })
        : t('timeRange', { min: formatDuration(min, tUnits), max: formatDuration(max, tUnits) })
  const faq = product.type === 'subscription' ? FAQ : FAQ.filter((k) => k !== 'Cancel')

  return (
    <Brand color={creator.brandColor}>
      {/* Bottom space clears the fixed buy bar (about 142 px on phones, 168 px with a code note) so the footer links stay tappable. */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 pb-[calc(13rem+env(safe-area-inset-bottom))]">
        <header className="flex flex-col gap-4">
          <RecipePhoto
            path={product.coverPath}
            alt=""
            aspect="16/9"
            priority
            sizes="(min-width: 768px) 768px, 100vw"
            className="sm:rounded-b-xl"
          />
          <div className="flex flex-col gap-2 px-4">
            <h1 className="text-[32px] leading-tight">{product.title}</h1>
            <p className="text-sm text-muted-foreground">
              <Link href={base} className="font-medium text-foreground underline underline-offset-4">
                {t('by', { name: creator.displayName })}
              </Link>
            </p>
            <p className="text-xl font-semibold">{priceLabel}</p>
            {/* Reloads the page with ?code=…; the buy bar checks it and shows the new price (D28). */}
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground underline underline-offset-4">
                {t('haveCode')}
              </summary>
              <form method="get" className="mt-2 flex max-w-xs gap-2">
                <label htmlFor="code" className="sr-only">
                  {t('codeLabel')}
                </label>
                <Input
                  id="code"
                  name="code"
                  required
                  maxLength={20}
                  autoCapitalize="characters"
                  className="uppercase"
                />
                <Button type="submit" variant="outline">
                  {t('applyCode')}
                </Button>
              </form>
            </details>
            {product.description && <p className="text-[17px] whitespace-pre-line">{product.description}</p>}
          </div>
        </header>

        <section aria-labelledby="inside-heading" className="flex flex-col gap-3 px-4">
          <h2 id="inside-heading" className="text-xl">
            {t('inside')}
          </h2>
          <ul className="grid gap-2 text-[15px] sm:grid-cols-2">
            <Feature icon={<UtensilsCrossed />}>{t('recipeCount', { count: recipes.length })}</Feature>
            {time && <Feature icon={<Clock />}>{time}</Feature>}
            <Feature icon={<FileDown />}>{t('includesPdf')}</Feature>
            <Feature icon={<Smartphone />}>{t('anyPhone')}</Feature>
          </ul>
        </section>

        {recipes.length > 0 && (
          <section aria-label={t('recipeCount', { count: recipes.length })} className="px-4">
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {recipes.map((r) => (
                <li key={r.id}>
                  {r.isPreview ? (
                    <RecipeCard recipe={r} href={`${base}/${product.slug}/r/${r.slug}`} badge={t('freePreview')} />
                  ) : (
                    <RecipeCard recipe={r} href={`${base}/${product.slug}/r/${r.slug}`} locked />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <ReviewList reviews={reviews} creatorName={creator.displayName} />

        <section aria-labelledby="faq-heading" className="flex flex-col gap-2 px-4">
          <h2 id="faq-heading" className="text-xl">
            {t('faq')}
          </h2>
          <div className="divide-y rounded-xl bg-card shadow-card">
            {faq.map((key) => (
              <details key={key} className="group p-4">
                <summary className="flex min-h-8 cursor-pointer items-center font-semibold">{t(`faq${key}Q`)}</summary>
                <p className="mt-2 text-[15px] text-muted-foreground">{t(`faq${key}A`)}</p>
              </details>
            ))}
          </div>
        </section>

        <footer className="border-t px-4 pt-6">
          <LegalLinks reportPath={`${base}/${product.slug}`} />
        </footer>
      </main>

      <Suspense fallback={<BuyBarSkeleton cta={cta} />}>
        <BuyBar
          productId={product.id}
          searchParams={searchParams}
          cta={cta}
          terms={product.interval ? t('renews', { price: priceLabel }) : undefined}
        />
      </Suspense>
    </Brand>
  )
}

function Feature({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-lg bg-card p-3 shadow-card [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary">
      <span aria-hidden>{icon}</span>
      {children}
    </li>
  )
}

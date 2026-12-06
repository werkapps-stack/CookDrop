import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { formatPrice } from '@/lib/format'

export type ProductCardData = {
  slug: string
  title: string
  description: string | null
  type: 'cookbook' | 'subscription'
  interval: 'month' | 'year' | null
  priceCents: number
  currency: string
  coverPath: string | null
  recipeCount: number
}

/** Price label shared by cards and the product page: "€19" or "€6.99/month". */
export function usePriceLabel() {
  const t = useTranslations('storefront')
  const locale = useLocale()
  return (p: Pick<ProductCardData, 'priceCents' | 'currency' | 'interval'>) => {
    const price = formatPrice(p.priceCents, p.currency, locale)
    return p.interval ? t('perInterval', { price, interval: p.interval }) : price
  }
}

export function ProductCard({ product, href }: { product: ProductCardData; href: string }) {
  const t = useTranslations()
  const price = usePriceLabel()
  return (
    <Link
      href={href}
      className="flex flex-col overflow-hidden rounded-xl bg-card shadow-card focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <RecipePhoto path={product.coverPath} alt="" aspect="16/9" sizes="(min-width: 768px) 384px, 100vw" />
      <div className="flex flex-col gap-1 p-4">
        {product.type === 'subscription' && (
          <span className="self-start rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
            {t('storefront.subscription')}
          </span>
        )}
        <h3 className="text-xl">{product.title}</h3>
        {product.description && <p className="line-clamp-2 text-sm text-muted-foreground">{product.description}</p>}
        <p className="mt-1 flex items-center justify-between text-sm">
          <span className="font-semibold">{price(product)}</span>
          <span className="text-muted-foreground">{t('product.recipeCount', { count: product.recipeCount })}</span>
        </p>
      </div>
    </Link>
  )
}

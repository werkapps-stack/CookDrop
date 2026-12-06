import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Clock, Lock } from 'lucide-react'
import { formatDuration, totalMinutes } from '@/lib/format'
import { RecipePhoto } from './recipe-photo'

type Card = { title: string; photoPath: string | null; prepMinutes: number | null; cookMinutes: number | null }

/** Spec: 4:5 photo, title (2 lines max), total time, lock icon if locked. */
export function RecipeCard({
  recipe,
  href,
  locked = false,
  badge,
}: {
  recipe: Card
  href?: string
  locked?: boolean
  badge?: string
}) {
  const t = useTranslations()
  const tUnits = useTranslations('units')
  const minutes = totalMinutes(recipe.prepMinutes, recipe.cookMinutes)
  const body = (
    <>
      <div className="relative">
        <RecipePhoto path={recipe.photoPath} alt="" sizes="(min-width: 1024px) 25vw, 50vw" className="rounded-lg" />
        {badge && (
          <span className="absolute top-2 left-2 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-foreground shadow-card">
            {badge}
          </span>
        )}
        {locked && (
          <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-card/90 shadow-card">
            <Lock aria-label={t('product.locked')} className="size-4" />
          </span>
        )}
      </div>
      <h3 className="mt-2 line-clamp-2 font-sans text-sm font-semibold">{recipe.title}</h3>
      {minutes !== null && minutes > 0 && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock aria-hidden className="size-3.5" />
          {formatDuration(minutes, tUnits)}
        </p>
      )}
    </>
  )
  return href ? (
    <Link
      href={href}
      className="block rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {body}
    </Link>
  ) : (
    <div>{body}</div>
  )
}

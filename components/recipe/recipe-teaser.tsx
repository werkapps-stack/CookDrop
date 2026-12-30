import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Clock, Lock, Users } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { formatDuration } from '@/lib/format'
import { RecipePhoto } from './recipe-photo'

export type RecipeTeaserData = {
  title: string
  description: string | null
  photoPath: string | null
  servings: number
  prepMinutes: number | null
  cookMinutes: number | null
  diets: string[] | null
  ingredientCount: number
  stepCount: number
}

/**
 * A locked recipe, as linked from a creator's reel: everything that sells it, nothing that gives it
 * away. The data has no ingredients or steps (lib/dal/public.ts), so the blurred lines are decoration.
 */
export function RecipeTeaser({
  recipe,
  productTitle,
  cta,
  href,
}: {
  recipe: RecipeTeaserData
  productTitle: string
  cta: string
  href: string
}) {
  const t = useTranslations('recipe')
  const tUnits = useTranslations('units')
  const tDiets = useTranslations('diets')
  const times = [
    [t('prep'), recipe.prepMinutes],
    [t('cook'), recipe.cookMinutes],
  ].filter((x): x is [string, number] => typeof x[1] === 'number' && x[1] > 0)

  return (
    <article className="flex flex-col gap-6">
      <RecipePhoto
        path={recipe.photoPath}
        alt={recipe.title}
        aspect="4/5"
        sizes="(min-width: 768px) 480px, 100vw"
        className="rounded-xl md:aspect-video!"
        priority
      />
      <header className="flex flex-col gap-3">
        <h1 className="text-2xl">{recipe.title}</h1>
        {recipe.description && <p className="text-muted-foreground">{recipe.description}</p>}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <li className="flex items-center gap-1">
            <Users aria-hidden className="size-4" />
            {t('servings', { count: recipe.servings })}
          </li>
          {times.map(([label, minutes]) => (
            <li key={label} className="flex items-center gap-1">
              <Clock aria-hidden className="size-4" />
              {label} {formatDuration(minutes, tUnits)}
            </li>
          ))}
        </ul>
        {recipe.diets && recipe.diets.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {recipe.diets.map((d) => (
              <li key={d} className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
                {tDiets(d)}
              </li>
            ))}
          </ul>
        )}
      </header>

      <section
        aria-labelledby="locked-heading"
        className="relative min-h-56 overflow-hidden rounded-xl bg-card p-6 shadow-card"
      >
        <div aria-hidden className="flex flex-col gap-3 opacity-60 blur-[3px] select-none">
          {[72, 55, 80, 48, 66].map((width) => (
            <div key={width} className="h-3 rounded-full bg-muted-foreground/30" style={{ width: `${width}%` }} />
          ))}
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card/70 p-6 text-center">
          <span className="grid size-10 place-items-center rounded-full bg-muted">
            <Lock aria-hidden className="size-5" />
          </span>
          <h2 id="locked-heading" className="text-lg">
            {t('lockedTitle', { title: productTitle })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t('lockedCounts', { ingredients: recipe.ingredientCount, steps: recipe.stepCount })}
          </p>
        </div>
      </section>

      <Link href={href} className={buttonVariants({ size: 'lg' })}>
        {cta}
      </Link>
    </article>
  )
}

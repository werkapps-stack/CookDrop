import { useTranslations } from 'next-intl'
import { Clock, Users } from 'lucide-react'
import { formatAmount } from '@/lib/recipes/amount'
import { groupIngredients, isBlankIngredient } from '@/lib/recipes/group'
import { formatDuration } from '@/lib/format'
import type { Ingredient, Nutrition, Step } from '@/lib/schemas/recipe'
import { RecipePhoto } from './recipe-photo'

export type RecipeViewData = {
  title: string
  description: string | null
  photoPath: string | null
  servings: number
  prepMinutes: number | null
  cookMinutes: number | null
  ingredients: Ingredient[]
  steps: Step[]
  nutrition: Nutrition
  diets: string[]
  reelUrl: string | null
}

/**
 * Read-only recipe. Used by the editor's live preview, the public preview page and (from M5,
 * with scaler and units) the buyer's vault. Pure: no data access, safe in client components.
 */
export function RecipeView({ recipe }: { recipe: RecipeViewData }) {
  const t = useTranslations('recipe')
  const tUnits = useTranslations('units')
  const tDiets = useTranslations('diets')
  const ingredients = recipe.ingredients.filter((i) => !isBlankIngredient(i))
  const steps = recipe.steps.filter((s) => s.text.trim())
  const times = [
    [t('prep'), recipe.prepMinutes],
    [t('cook'), recipe.cookMinutes],
  ].filter((x): x is [string, number] => typeof x[1] === 'number' && x[1] > 0)
  const nutrition = recipe.nutrition
    ? (['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).filter((k) => recipe.nutrition?.[k] != null)
    : []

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
        {recipe.diets.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {recipe.diets.map((d) => (
              <li key={d} className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
                {tDiets(d)}
              </li>
            ))}
          </ul>
        )}
        {recipe.reelUrl && (
          <a
            href={recipe.reelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-primary underline underline-offset-4"
          >
            {t('watchReel')}
          </a>
        )}
      </header>

      {ingredients.length > 0 && (
        <section aria-labelledby="ingredients">
          <h2 id="ingredients" className="mb-3 text-xl">
            {t('ingredients')}
          </h2>
          {groupIngredients(ingredients).map((g, gi) => (
            <div key={gi} className="mb-4">
              {g.group && <h3 className="mb-2 font-sans text-sm font-semibold text-muted-foreground">{g.group}</h3>}
              <ul className="divide-y divide-border">
                {g.items.map(({ ingredient: i, index }) => (
                  <li key={index} className="flex gap-3 py-2.5">
                    <span className="min-w-16 shrink-0 font-semibold tabular-nums">
                      {formatAmount(i.amount)} {i.unit}
                    </span>
                    <span>
                      {i.item}
                      {i.note && <span className="text-muted-foreground">, {i.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {steps.length > 0 && (
        <section aria-labelledby="steps">
          <h2 id="steps" className="mb-3 text-xl">
            {t('steps')}
          </h2>
          <ol className="flex flex-col gap-4">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold"
                >
                  {i + 1}
                </span>
                <div className="flex flex-col gap-1 pt-0.5">
                  <p>{s.text}</p>
                  {s.timer_seconds && (
                    <span className="flex w-fit items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium">
                      <Clock aria-hidden className="size-3.5" />
                      {formatDuration(Math.round(s.timer_seconds / 60), tUnits)}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {nutrition.length > 0 && (
        <section aria-labelledby="nutrition">
          <h2 id="nutrition" className="mb-3 text-xl">
            {t('nutrition')}
          </h2>
          <dl className="grid grid-cols-4 gap-2 text-center">
            {nutrition.map((k) => (
              <div key={k} className="rounded-lg bg-muted p-2">
                <dt className="text-xs text-muted-foreground">{t(`macros.${k}`)}</dt>
                <dd className="font-semibold tabular-nums">
                  {recipe.nutrition?.[k]}
                  {k !== 'kcal' && ' g'}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </article>
  )
}

import { useTranslations } from 'next-intl'
import { RecipeCard } from '@/components/recipe/recipe-card'

type Card = {
  id: string
  title: string
  photoPath: string | null
  prepMinutes: number | null
  cookMinutes: number | null
}

/** Search results and cookbook contents: cards that open the full recipe. */
export function RecipeGrid({ recipes }: { recipes: Card[] }) {
  const t = useTranslations('search')
  if (recipes.length === 0) return <p className="py-8 text-center text-muted-foreground">{t('noResults')}</p>
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
      {recipes.map((r) => (
        <li key={r.id}>
          <RecipeCard recipe={r} href={`/r/${r.id}`} />
        </li>
      ))}
    </ul>
  )
}

/** "Recently cooked" and "Favourites" on the library page: one swipeable row. */
export function RecipeRow({ title, recipes }: { title: string; recipes: Card[] }) {
  if (recipes.length === 0) return null
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-xl">{title}</h2>
      <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2">
        {recipes.map((r) => (
          <li key={r.id} className="w-36 shrink-0 snap-start sm:w-44">
            <RecipeCard recipe={r} href={`/r/${r.id}`} />
          </li>
        ))}
      </ul>
    </section>
  )
}

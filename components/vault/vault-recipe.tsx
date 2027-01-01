'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Heart, ListPlus } from 'lucide-react'
import { addToShoppingList, toggleFavorite } from '@/app/actions/vault'
import {
  IngredientList,
  NutritionGrid,
  RecipeHeader,
  StepList,
  type RecipeViewData,
} from '@/components/recipe/recipe-view'
import { Button, buttonVariants } from '@/components/ui/button'
import { detectSystem, type UnitSystem } from '@/lib/recipes/units'
import { cn } from '@/lib/utils'
import { ServingsStepper, UnitToggle } from './recipe-controls'
import { useRecipePrefs } from './use-recipe-prefs'

export type VaultRecipeData = RecipeViewData & { id: string; isFavorite: boolean }

/**
 * A bought recipe (spec: recipe screen): servings stepper, Metric/US, ingredient ticks, add to
 * shopping list, favourite heart and "Start cooking". Servings and units are remembered per recipe.
 */
export function VaultRecipe({ recipe }: { recipe: VaultRecipeData }) {
  const t = useTranslations('vault')
  const [prefs, setPrefs] = useRecipePrefs(recipe.id, recipe.servings)
  const written = detectSystem(recipe.ingredients.map((i) => i.unit))
  const hasSteps = recipe.steps.some((s) => s.text.trim())

  return (
    <article className="flex flex-col gap-6">
      <RecipeHeader recipe={recipe} action={<FavoriteButton recipeId={recipe.id} initial={recipe.isFavorite} />} />
      <IngredientList
        ingredients={recipe.ingredients}
        baseServings={recipe.servings}
        servings={prefs.servings}
        system={prefs.system}
        checkable
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ServingsStepper value={prefs.servings} onChange={(servings) => setPrefs({ servings })} />
          <UnitToggle value={prefs.system ?? written} onChange={(system) => setPrefs({ system })} />
        </div>
      </IngredientList>
      <AddToList recipeId={recipe.id} servings={prefs.servings} system={prefs.system ?? written} />
      <StepList steps={recipe.steps} />
      <NutritionGrid nutrition={recipe.nutrition} />
      {hasSteps && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4">
          <Link
            href={`/r/${recipe.id}/cook`}
            className={buttonVariants({ size: 'lg', className: 'w-full shadow-card' })}
          >
            {t('startCooking')}
          </Link>
        </div>
      )}
    </article>
  )
}

function FavoriteButton({ recipeId, initial }: { recipeId: string; initial: boolean }) {
  const t = useTranslations('vault')
  const [on, setOn] = useState(initial)
  const [, startTransition] = useTransition()

  function toggle() {
    const next = !on
    setOn(next)
    startTransition(async () => {
      const result = await toggleFavorite(recipeId, next)
      if (!result.ok) setOn(!next)
    })
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={on}
      aria-label={t('favorite')}
      onClick={toggle}
      className="-mt-1 shrink-0"
    >
      <Heart aria-hidden className={cn('size-6', on && 'fill-primary text-primary')} />
    </Button>
  )
}

function AddToList({ recipeId, servings, system }: { recipeId: string; servings: number; system: UnitSystem }) {
  const t = useTranslations()
  const [status, setStatus] = useState('idle')
  const [pending, startTransition] = useTransition()

  function add() {
    startTransition(async () => {
      const result = await addToShoppingList({ id: recipeId, servings, system })
      setStatus(result.ok ? 'added' : result.error)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="outline" onClick={add} disabled={pending} className="self-start">
        <ListPlus aria-hidden />
        {t('vault.addToList')}
      </Button>
      <p role="status" className="text-sm">
        {status === 'added' ? (
          <>
            {t('vault.added')}{' '}
            <Link href="/shopping-list" className="font-semibold text-primary underline underline-offset-4">
              {t('vault.viewList')}
            </Link>
          </>
        ) : status !== 'idle' ? (
          <span className="text-destructive">{t(`errors.${status}`)}</span>
        ) : null}
      </p>
    </div>
  )
}

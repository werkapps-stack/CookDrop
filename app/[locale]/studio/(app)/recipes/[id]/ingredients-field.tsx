'use client'

import { useState } from 'react'
import { Controller, useFieldArray, useWatch, type Control, type UseFormSetValue } from 'react-hook-form'
import { useLocale, useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, TriangleAlert, Trash2 } from 'lucide-react'
import { AmountInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { groupIngredients } from '@/lib/recipes/group'
import { parseIngredientBlock } from '@/lib/recipes/parse'
import { COMMON_UNITS, unitLabel } from '@/lib/recipes/units'
import type { Ingredient, RecipeInput } from '@/lib/schemas/recipe'
import { cn } from '@/lib/utils'

const blank = (group: string | null): Ingredient => ({ group, amount: null, unit: '', item: '', note: '' })

/**
 * Ingredient rows in sections. Rows move within their section; paste a block to add many at once.
 * Rows named in `review` (from an AI import, D30) are outlined in amber until they get an amount.
 */
export function IngredientsField({
  control,
  setValue,
  review = [],
}: {
  control: Control<RecipeInput>
  setValue: UseFormSetValue<RecipeInput>
  review?: string[]
}) {
  const t = useTranslations('recipeEditor')
  const locale = useLocale()
  const tCommon = useTranslations('common')
  const { fields, insert, append, remove, swap } = useFieldArray({ control, name: 'ingredients' })
  const ingredients = useWatch({ control, name: 'ingredients' })
  const [paste, setPaste] = useState('')

  const groups = groupIngredients(ingredients)
  const renameGroup = (indexes: number[], name: string) =>
    indexes.forEach((i) => setValue(`ingredients.${i}.group`, name, { shouldDirty: true }))

  return (
    <section className="flex flex-col gap-4" aria-labelledby="ingredients-heading">
      <h2 id="ingredients-heading" className="text-xl">
        {t('ingredients')}
      </h2>
      <datalist id="units">
        {/* German creators get "EL", "TL"…; both spellings are understood (D33). */}
        {COMMON_UNITS.map((u) => (
          <option key={u} value={unitLabel(u, locale)} />
        ))}
      </datalist>

      {groups.map((g, gi) => {
        const indexes = g.items.map((x) => x.index)
        const last = indexes.at(-1)!
        return (
          <div key={gi} className="flex flex-col gap-3">
            {g.group !== null && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`group-${gi}`}>{t('sectionName')}</Label>
                <Input
                  id={`group-${gi}`}
                  value={g.group}
                  placeholder={t('sectionPlaceholder')}
                  onChange={(e) => renameGroup(indexes, e.target.value)}
                  className="font-semibold"
                />
              </div>
            )}
            <ol className="flex flex-col gap-3">
              {g.items.map(({ index }, pos) => {
                const row = ingredients[index]
                const check = !!row && row.amount === null && review.includes(row.item)
                return (
                  <li
                    key={fields[index]?.id ?? index}
                    data-review={check || undefined}
                    className={cn(
                      'grid grid-cols-[6rem_6rem_1fr] gap-2 rounded-lg border bg-card p-2 sm:grid-cols-[5.5rem_6rem_1fr_1fr_auto]',
                      check && 'border-2 border-warning bg-warning/10',
                    )}
                  >
                    {check && (
                      <p id={`check-${index}`} className="col-span-full flex items-center gap-1.5 text-xs font-medium">
                        <TriangleAlert aria-hidden className="size-4 text-warning" />
                        {t('checkAmount')}
                      </p>
                    )}
                    <Controller
                      control={control}
                      name={`ingredients.${index}.amount`}
                      render={({ field }) => (
                        <AmountInput
                          aria-label={t('amount')}
                          aria-describedby={check ? `check-${index}` : undefined}
                          placeholder={t('amount')}
                          value={field.value}
                          onChange={field.onChange}
                        />
                      )}
                    />
                    <Controller
                      control={control}
                      name={`ingredients.${index}.unit`}
                      render={({ field }) => (
                        <Input
                          aria-label={t('unit')}
                          placeholder={t('unit')}
                          list="units"
                          autoCapitalize="none"
                          {...field}
                        />
                      )}
                    />
                    <Controller
                      control={control}
                      name={`ingredients.${index}.item`}
                      render={({ field }) => <Input aria-label={t('item')} placeholder={t('item')} {...field} />}
                    />
                    <Controller
                      control={control}
                      name={`ingredients.${index}.note`}
                      render={({ field }) => (
                        <Input
                          aria-label={t('note')}
                          placeholder={t('notePlaceholder')}
                          className="col-span-2 sm:col-span-1"
                          {...field}
                        />
                      )}
                    />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tCommon('moveUp')}
                        disabled={pos === 0}
                        onClick={() => swap(index, index - 1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tCommon('moveDown')}
                        disabled={pos === g.items.length - 1}
                        onClick={() => swap(index, index + 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tCommon('remove')}
                        onClick={() => remove(index)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ol>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => insert(last + 1, blank(g.group))}
            >
              {t('addIngredient')}
            </Button>
          </div>
        )
      })}

      <div className="flex flex-wrap gap-2">
        {groups.length === 0 && (
          <Button type="button" variant="outline" size="sm" onClick={() => append(blank(null))}>
            {t('addIngredient')}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={() => append(blank(''))}>
          {t('addSection')}
        </Button>
      </div>

      <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
        <Label htmlFor="paste">{t('pasteLabel')}</Label>
        <Textarea
          id="paste"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={4}
          aria-describedby="paste-hint"
        />
        <p id="paste-hint" className="text-xs text-muted-foreground">
          {t('pasteHint')}
        </p>
        <Button
          type="button"
          size="sm"
          className="self-start"
          disabled={!paste.trim()}
          onClick={() => {
            append(parseIngredientBlock(paste))
            setPaste('')
          }}
        >
          {t('pasteAdd')}
        </Button>
      </div>
    </section>
  )
}

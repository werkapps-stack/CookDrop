'use client'

import { useState } from 'react'
import { Controller, useFieldArray, type Control, type UseFormGetValues, type UseFormSetValue } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { NumberInput } from '@/components/inputs'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { detectTimerSeconds } from '@/lib/recipes/timer'
import type { RecipeInput } from '@/lib/schemas/recipe'

/** Steps with optional timers. A timer is suggested from the text ("bake 25 minutes") when left empty. */
export function StepsField({
  control,
  getValues,
  setValue,
}: {
  control: Control<RecipeInput>
  getValues: UseFormGetValues<RecipeInput>
  setValue: UseFormSetValue<RecipeInput>
}) {
  const t = useTranslations('recipeEditor')
  const tCommon = useTranslations('common')
  const { fields, append, remove, swap } = useFieldArray({ control, name: 'steps' })
  const [suggested, setSuggested] = useState<Set<string>>(new Set())

  function suggestTimer(index: number, id: string) {
    const step = getValues(`steps.${index}`)
    if (step.timer_seconds !== null) return
    const seconds = detectTimerSeconds(step.text)
    if (seconds === null) return
    setValue(`steps.${index}.timer_seconds`, seconds, { shouldDirty: true })
    setSuggested((s) => new Set(s).add(id))
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="steps-heading">
      <h2 id="steps-heading" className="text-xl">
        {t('steps')}
      </h2>
      <ol className="flex flex-col gap-3">
        {fields.map((field, index) => (
          <li key={field.id} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between">
              <Label htmlFor={`step-${field.id}`}>{t('step', { n: index + 1 })}</Label>
              <div className="flex">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tCommon('moveUp')}
                  disabled={index === 0}
                  onClick={() => swap(index, index - 1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tCommon('moveDown')}
                  disabled={index === fields.length - 1}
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
            </div>
            <Controller
              control={control}
              name={`steps.${index}.text`}
              render={({ field: f }) => (
                <Textarea
                  id={`step-${field.id}`}
                  rows={3}
                  {...f}
                  onBlur={() => {
                    f.onBlur()
                    suggestTimer(index, field.id)
                  }}
                />
              )}
            />
            <div className="flex items-center gap-3">
              <Label htmlFor={`timer-${field.id}`} className="shrink-0">
                {t('timerMinutes')}
              </Label>
              <Controller
                control={control}
                name={`steps.${index}.timer_seconds`}
                render={({ field: f }) => (
                  <NumberInput
                    id={`timer-${field.id}`}
                    className="w-24"
                    min={1}
                    max={1440}
                    value={f.value === null ? null : Math.round(f.value / 60)}
                    onChange={(minutes) => f.onChange(minutes === null ? null : minutes * 60)}
                  />
                )}
              />
              {suggested.has(field.id) && <span className="text-xs text-muted-foreground">{t('timerDetected')}</span>}
            </div>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => append({ text: '', timer_seconds: null })}
      >
        {t('addStep')}
      </Button>
    </section>
  )
}

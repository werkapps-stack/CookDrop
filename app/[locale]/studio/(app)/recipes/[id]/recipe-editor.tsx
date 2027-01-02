'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { deleteRecipeAction, saveRecipeAction } from '@/app/[locale]/studio/actions'
import { ImageUpload } from '@/components/image-upload'
import { NumberInput, TagsInput } from '@/components/inputs'
import { RecipeView } from '@/components/recipe/recipe-view'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { DIETS, type RecipeInput } from '@/lib/schemas/recipe'
import { cn } from '@/lib/utils'
import type { RecipeDraft } from '@/lib/recipes/ai-draft'
import { ImportPanel } from './import-panel'
import { IngredientsField } from './ingredients-field'
import { StepsField } from './steps-field'

type SaveState = 'saved' | 'saving' | 'error'
const AUTOSAVE_MS = 3000

export function RecipeEditor({
  id,
  initial,
  importEnabled,
}: {
  id: string
  initial: RecipeInput
  importEnabled: boolean
}) {
  const t = useTranslations('recipeEditor')
  const tCommon = useTranslations('common')
  const tDiets = useTranslations('diets')
  const router = useRouter()
  const { control, register, setValue, getValues } = useForm<RecipeInput>({ defaultValues: initial })
  const values = useWatch({ control }) as RecipeInput
  const [state, setState] = useState<SaveState>('saved')
  const [problems, setProblems] = useState<string[]>([])
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const lastSaved = useRef(JSON.stringify(initial))
  const [review, setReview] = useState<string[]>([])
  const isEmpty = (r: RecipeInput) => !r.title.trim() && r.ingredients.length === 0 && r.steps.length === 0

  // An AI draft replaces the written fields; photo, reel URL and publishing stay as they are (D30).
  const applyDraft = (draft: RecipeDraft) => {
    const dirty = { shouldDirty: true }
    setValue('title', draft.title, dirty)
    setValue('description', draft.description, dirty)
    setValue('servings', draft.servings, dirty)
    setValue('prepMinutes', draft.prepMinutes, dirty)
    setValue('cookMinutes', draft.cookMinutes, dirty)
    setValue('ingredients', draft.ingredients, dirty)
    setValue('steps', draft.steps, dirty)
    setValue('tags', draft.tags, dirty)
    setValue('diets', draft.diets, dirty)
    setReview(draft.review)
  }

  const save = useCallback(async () => {
    const snapshot = getValues()
    const json = JSON.stringify(snapshot)
    if (json === lastSaved.current) return true
    setState('saving')
    const result = await saveRecipeAction(id, snapshot)
    if (result.ok) {
      lastSaved.current = json
      setState('saved')
      setProblems([])
      return true
    }
    if (result.error === 'notReady') {
      // Keep the work as a draft and say what's missing.
      setProblems(result.details ?? [])
      setValue('isPublished', false)
      setState('saving')
      return false
    }
    setState('error')
    return false
  }, [getValues, id, setValue])

  // Autosave 3 s after the last change (spec).
  useEffect(() => {
    if (JSON.stringify(values) === lastSaved.current) return
    const timer = setTimeout(() => void save(), AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [values, save])

  // Save right away when the tab is hidden (switching apps on a phone).
  useEffect(() => {
    const flush = () => document.visibilityState === 'hidden' && void save()
    document.addEventListener('visibilitychange', flush)
    return () => document.removeEventListener('visibilitychange', flush)
  }, [save])

  const status = { saved: tCommon('saved'), saving: tCommon('saving'), error: tCommon('saveFailed') }[state]

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-0 z-30 -mx-4 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:-mx-8 lg:px-8">
        <Link
          href="/studio/recipes"
          onClick={async (e) => {
            e.preventDefault()
            await save()
            router.push('/studio/recipes')
          }}
          className={buttonVariants({ variant: 'ghost', size: 'sm' })}
        >
          <ArrowLeft aria-hidden />
          {tCommon('back')}
        </Link>
        <p role="status" className={cn('text-sm', state === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
          {status}
        </p>
        <div className="flex gap-1 rounded-full bg-muted p-1 lg:hidden" role="tablist">
          {(['edit', 'preview'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className="min-h-9 rounded-full px-3 text-sm font-medium aria-selected:bg-card aria-selected:shadow-card"
            >
              {tCommon(key)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className={cn('flex flex-col gap-8', tab === 'preview' && 'hidden lg:flex')}>
          <form className="flex flex-col gap-8" onSubmit={(e) => e.preventDefault()}>
            <PublishToggle
              checked={values.isPublished}
              onChange={(on) => {
                setValue('isPublished', on, { shouldDirty: true })
                void save()
              }}
              problems={problems}
            />

            <ImportPanel
              enabled={importEnabled}
              open={isEmpty(initial)}
              reelUrl={() => getValues('reelUrl')}
              hasContent={() => !isEmpty(getValues())}
              onDraft={applyDraft}
            />

            <div className="flex flex-col gap-2">
              <Label htmlFor="title">{t('title')}</Label>
              <Input id="title" placeholder={t('titlePlaceholder')} {...register('title')} />
            </div>

            <Controller
              control={control}
              name="photoPath"
              render={({ field }) => (
                <ImageUpload
                  label={t('photo')}
                  kind="recipe"
                  value={field.value}
                  onChange={field.onChange}
                  className="max-w-xs"
                />
              )}
            />

            <div className="flex flex-col gap-2">
              <Label htmlFor="description">{t('description')}</Label>
              <Textarea id="description" rows={3} {...register('description')} />
            </div>

            <div className="grid grid-cols-3 gap-3">
              {(['servings', 'prepMinutes', 'cookMinutes'] as const).map((name) => (
                <div key={name} className="flex flex-col gap-2">
                  <Label htmlFor={name}>{t(name)}</Label>
                  <Controller
                    control={control}
                    name={name}
                    render={({ field }) => (
                      <NumberInput
                        id={name}
                        min={name === 'servings' ? 1 : 0}
                        max={name === 'servings' ? 50 : 1440}
                        value={field.value}
                        onChange={(v) => field.onChange(name === 'servings' ? (v ?? 1) : v)}
                      />
                    )}
                  />
                </div>
              ))}
            </div>

            <IngredientsField control={control} setValue={setValue} review={review} />
            <StepsField control={control} getValues={getValues} setValue={setValue} />

            <div className="flex flex-col gap-2">
              <Label htmlFor="tags">{t('tags')}</Label>
              <Controller
                control={control}
                name="tags"
                render={({ field }) => (
                  <TagsInput id="tags" aria-describedby="tags-hint" value={field.value} onChange={field.onChange} />
                )}
              />
              <p id="tags-hint" className="text-xs text-muted-foreground">
                {t('tagsHint')}
              </p>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">{t('diets')}</legend>
              <Controller
                control={control}
                name="diets"
                render={({ field }) => (
                  <div className="flex flex-wrap gap-2">
                    {DIETS.map((d) => {
                      const on = field.value.includes(d)
                      return (
                        <label
                          key={d}
                          className="flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                        >
                          <input
                            type="checkbox"
                            className="sr-only"
                            checked={on}
                            onChange={() =>
                              field.onChange(on ? field.value.filter((x) => x !== d) : [...field.value, d])
                            }
                          />
                          {tDiets(d)}
                        </label>
                      )
                    })}
                  </div>
                )}
              />
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">
                {t('nutrition')} <span className="text-muted-foreground">({tCommon('optional')})</span>
              </legend>
              <Controller
                control={control}
                name="nutrition"
                render={({ field }) => (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {(
                      [
                        ['kcal', 'kcal'],
                        ['protein_g', 'protein'],
                        ['carbs_g', 'carbs'],
                        ['fat_g', 'fat'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="flex flex-col gap-1.5">
                        <Label htmlFor={key}>{t(label)}</Label>
                        <NumberInput
                          id={key}
                          max={10000}
                          value={field.value?.[key] ?? null}
                          onChange={(v) => {
                            const next = {
                              kcal: null,
                              protein_g: null,
                              carbs_g: null,
                              fat_g: null,
                              ...field.value,
                              [key]: v,
                            }
                            field.onChange(Object.values(next).every((x) => x === null) ? null : next)
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              />
            </fieldset>

            <div className="flex flex-col gap-2">
              <Label htmlFor="reelUrl">{t('reelUrl')}</Label>
              <Input
                id="reelUrl"
                type="url"
                inputMode="url"
                placeholder="https://www.instagram.com/reel/…"
                aria-describedby="reel-hint"
                {...register('reelUrl')}
              />
              <p id="reel-hint" className="text-xs text-muted-foreground">
                {t('reelHint')}
              </p>
            </div>
          </form>

          <form
            action={deleteRecipeAction.bind(null, id)}
            onSubmit={(e) => {
              if (!confirm(t('deleteConfirm'))) e.preventDefault()
            }}
            className="border-t pt-6"
          >
            <Button type="submit" variant="destructive">
              {tCommon('delete')}
            </Button>
          </form>
        </div>

        <aside
          className={cn('lg:sticky lg:top-20 lg:self-start', tab === 'edit' && 'hidden lg:block')}
          aria-label={tCommon('preview')}
        >
          <div className="rounded-xl bg-card p-4 shadow-card">
            <RecipeView
              recipe={{ ...values, description: values.description || null, reelUrl: values.reelUrl || null }}
            />
          </div>
        </aside>
      </div>
    </div>
  )
}

function PublishToggle({
  checked,
  onChange,
  problems,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  problems: string[]
}) {
  const t = useTranslations('recipeEditor')
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-card p-4 shadow-card">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="flex flex-col">
          <span className="font-semibold">{t('publish')}</span>
          <span className="text-xs text-muted-foreground">{t('publishHint')}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="size-6 accent-primary"
        />
      </label>
      {problems.length > 0 && (
        <div role="alert" className="text-sm text-destructive">
          <p>{t('cannotPublish')}</p>
          <ul className="list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{t(`problems.${p}`)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

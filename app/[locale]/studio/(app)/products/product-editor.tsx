'use client'

import { useState, useTransition } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { deleteProductAction, saveProductAction, setProductStatusAction } from '@/app/[locale]/studio/actions'
import { FormField } from '@/components/form-field'
import { ImageUpload } from '@/components/image-upload'
import { PriceInput } from '@/components/inputs'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { APP_DOMAIN } from '@/lib/config'
import { MAX_PREVIEWS, productSchema, type ProductInput } from '@/lib/schemas/product'
import { slugify } from '@/lib/slug'

type Status = 'draft' | 'published' | 'archived'
type RecipeOption = { id: string; title: string; photoPath: string | null; isPublished: boolean }

export function ProductEditor({
  id,
  initial,
  status,
  handle,
  recipes,
}: {
  id: string | null
  initial: ProductInput
  status: Status
  handle: string
  recipes: RecipeOption[]
}) {
  const t = useTranslations('productEditor')
  const tCommon = useTranslations('common')
  const tErrors = useTranslations('errors')
  const tNav = useTranslations('studio.nav')
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  // Errors show where the action was taken: publishing at the top, saving by the Save button.
  const [error, setError] = useState<{ from: 'status' | 'save'; key: string } | null>(null)
  const [saved, setSaved] = useState(false)
  const [slugTouched, setSlugTouched] = useState(id !== null)
  const form = useForm<ProductInput>({ resolver: zodResolver(productSchema), defaultValues: initial })
  const { control, register, setValue, formState } = form
  const { fields, append, remove, swap } = useFieldArray({ control, name: 'recipes' })
  const type = useWatch({ control, name: 'type' })
  const slug = useWatch({ control, name: 'slug' })
  const selected = useWatch({ control, name: 'recipes' })
  const byId = new Map(recipes.map((r) => [r.id, r]))
  const available = recipes.filter((r) => !selected.some((s) => s.recipeId === r.id))
  const previewCount = selected.filter((s) => s.isPreview).length

  const run = (from: 'status' | 'save', action: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      setError(null)
      setSaved(false)
      const result = await action()
      if (!result.ok) return setError({ from, key: result.error ?? 'generic' })
      setSaved(from === 'save')
      router.refresh()
    })
  const setStatus = (status: Status) => run('status', () => setProductStatusAction(id!, status))
  const errorFrom = (from: 'status' | 'save') =>
    error?.from === from && (
      <p role="alert" className="text-sm text-destructive">
        {tErrors(error.key)}{' '}
        {error.key === 'payoutsNotReady' && (
          <Link href="/studio/payouts" className="font-medium underline underline-offset-4">
            {tNav('payouts')}
          </Link>
        )}
      </p>
    )

  const onSave = form.handleSubmit((values) => run('save', () => saveProductAction(id, values)))
  const fieldError = (key: keyof ProductInput) => formState.errors[key]?.message as string | undefined

  return (
    <div className="flex flex-col gap-8">
      {id && (
        <section className="flex flex-col gap-3 rounded-lg bg-card p-4 shadow-card">
          <p className="text-sm font-semibold" data-testid="product-status">
            {status === 'published' ? t('statusLive') : status === 'archived' ? t('statusArchived') : t('statusDraft')}
          </p>
          <div className="flex flex-wrap gap-2">
            {status !== 'published' && (
              <Button type="button" disabled={pending} onClick={() => setStatus('published')}>
                {t('publish')}
              </Button>
            )}
            {status === 'published' && (
              <Button type="button" variant="outline" disabled={pending} onClick={() => setStatus('draft')}>
                {t('unpublish')}
              </Button>
            )}
            {status !== 'archived' && (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setStatus('archived')}>
                {t('archive')}
              </Button>
            )}
          </div>
          {errorFrom('status')}
        </section>
      )}

      <form onSubmit={onSave} noValidate className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{t('type')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['cookbook', 'subscription'] as const).map((value) => (
              <label
                key={value}
                className="flex cursor-pointer flex-col rounded-lg border bg-card p-3 has-checked:border-primary has-checked:ring-1 has-checked:ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  value={value}
                  className="sr-only"
                  {...register('type', {
                    onChange: (e) => setValue('interval', e.target.value === 'subscription' ? 'month' : null),
                  })}
                />
                <span className="font-semibold">{t(value)}</span>
                <span className="text-xs text-muted-foreground">{t(`${value}Hint`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <FormField
          id="title"
          label={t('title')}
          placeholder={t('titlePlaceholder')}
          error={fieldError('title')}
          {...register('title', {
            onChange: (e) => !slugTouched && setValue('slug', slugify(e.target.value, 'cookbook')),
          })}
        />
        <FormField
          id="slug"
          label={t('slug')}
          hint={`${APP_DOMAIN}/@${handle}/${slug || '…'}`}
          autoCapitalize="none"
          error={fieldError('slug')}
          {...register('slug', { onChange: () => setSlugTouched(true) })}
        />

        <div className="flex flex-col gap-2">
          <Label htmlFor="description">{t('description')}</Label>
          <Textarea id="description" rows={4} {...register('description')} />
        </div>

        <Controller
          control={control}
          name="coverPath"
          render={({ field }) => (
            <ImageUpload
              label={t('cover')}
              kind="product"
              aspect="16/9"
              value={field.value}
              onChange={field.onChange}
              className="max-w-md"
            />
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="price">{t('price')}</Label>
            <Controller
              control={control}
              name="priceCents"
              render={({ field }) => (
                <PriceInput
                  id="price"
                  value={field.value}
                  onChange={field.onChange}
                  aria-invalid={Boolean(fieldError('priceCents'))}
                />
              )}
            />
            {fieldError('priceCents') && (
              <p role="alert" className="text-xs text-destructive">
                {tErrors(fieldError('priceCents')!)}
              </p>
            )}
          </div>
          {type === 'subscription' && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="interval">{t('interval')}</Label>
              <select
                id="interval"
                className="h-11 rounded-lg border border-input bg-card px-3 text-base"
                {...register('interval')}
              >
                <option value="month">{t('month')}</option>
                <option value="year">{t('year')}</option>
              </select>
            </div>
          )}
        </div>

        <section className="flex flex-col gap-3" aria-labelledby="recipes-heading">
          <div>
            <h2 id="recipes-heading" className="text-xl">
              {t('recipes')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('recipesHint')}</p>
          </div>
          {fieldError('recipes') && (
            <p role="alert" className="text-sm text-destructive">
              {tErrors(fieldError('recipes')!)}
            </p>
          )}
          <ol aria-labelledby="recipes-heading" className="flex flex-col gap-2">
            {fields.map((field, index) => {
              const recipe = byId.get(field.recipeId)
              return (
                <li key={field.id} className="flex items-center gap-3 rounded-lg border bg-card p-2">
                  <RecipePhoto
                    path={recipe?.photoPath ?? null}
                    alt=""
                    aspect="1/1"
                    sizes="48px"
                    className="w-12 shrink-0 rounded-md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{recipe?.title || '—'}</p>
                    {recipe && !recipe.isPublished && (
                      <p className="text-xs text-muted-foreground">{t('draftRecipe')}</p>
                    )}
                    <Controller
                      control={control}
                      name={`recipes.${index}.isPreview`}
                      render={({ field: f }) => (
                        <label className="mt-1 flex min-h-8 items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={f.value}
                            disabled={!f.value && previewCount >= MAX_PREVIEWS}
                            onChange={(e) => f.onChange(e.target.checked)}
                          />
                          {t('previewToggle')}
                        </label>
                      )}
                    />
                  </div>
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
                </li>
              )
            })}
          </ol>

          <div className="rounded-lg border bg-card p-3">
            <h3 className="font-sans text-sm font-semibold">{t('addRecipes')}</h3>
            {available.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t('noRecipesLeft')}</p>
            ) : (
              <ul className="mt-2 flex flex-col divide-y">
                {available.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="truncate text-sm">
                      {r.title || '—'}
                      {!r.isPublished && <span className="text-muted-foreground"> · {t('draftRecipe')}</span>}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`${tCommon('add')}: ${r.title}`}
                      onClick={() => append({ recipeId: r.id, isPreview: false })}
                    >
                      {tCommon('add')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {errorFrom('save')}
        {saved && (
          <p role="status" className="text-sm text-success">
            {tCommon('saved')}
          </p>
        )}
        <div className="sticky bottom-20 z-20 lg:bottom-4">
          <Button type="submit" size="lg" className="w-full shadow-card sm:w-auto" disabled={pending}>
            {id ? tCommon('save') : t('create')}
          </Button>
        </div>
      </form>

      {id && status === 'draft' && (
        <form
          action={deleteProductAction.bind(null, id)}
          onSubmit={(e) => {
            if (!confirm(t('deleteConfirm'))) e.preventDefault()
          }}
          className="border-t pt-6"
        >
          <Button type="submit" variant="destructive">
            {t('deleteDraft')}
          </Button>
        </form>
      )}
    </div>
  )
}

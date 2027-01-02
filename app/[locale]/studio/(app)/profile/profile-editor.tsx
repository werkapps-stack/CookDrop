'use client'

import { useState, useTransition } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { saveProfileAction } from '@/app/[locale]/studio/actions'
import { FormField } from '@/components/form-field'
import { ImageUpload } from '@/components/image-upload'
import { CreatorHeader } from '@/components/storefront/creator-header'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { accessibleOnWhite, HEX_COLOR } from '@/lib/color'
import { APP_DOMAIN } from '@/lib/config'
import { profileSchema, type ProfileInput } from '@/lib/schemas/profile'

const SOCIALS = ['instagram', 'tiktok', 'youtube', 'website'] as const

export function ProfileEditor({ initial }: { initial: ProfileInput }) {
  const t = useTranslations('profile')
  const tCommon = useTranslations('common')
  const tErrors = useTranslations('errors')
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: boolean; error?: string } | null>(null)
  const { control, register, handleSubmit, formState, setValue } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    defaultValues: initial,
  })
  const values = useWatch({ control }) as ProfileInput
  const errors = formState.errors
  const color = HEX_COLOR.test(values.brandColor) ? values.brandColor : initial.brandColor

  const onSubmit = handleSubmit((input) =>
    startTransition(async () => {
      setResult(null)
      const res = await saveProfileAction(input)
      setResult(res)
      if (res.ok) router.refresh()
    }),
  )

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
        <FormField
          id="handle"
          label={t('handle')}
          hint={`${APP_DOMAIN}/@${values.handle} · ${t('handleHint')}`}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          error={errors.handle?.message}
          {...register('handle')}
        />
        <FormField
          id="displayName"
          label={t('displayName')}
          error={errors.displayName?.message}
          {...register('displayName')}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="bio">{t('bio')}</Label>
          <Textarea id="bio" rows={3} maxLength={300} aria-invalid={Boolean(errors.bio)} {...register('bio')} />
          {errors.bio?.message && (
            <p role="alert" className="text-xs text-destructive">
              {tErrors(errors.bio.message)}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Controller
            control={control}
            name="avatarPath"
            render={({ field }) => (
              <ImageUpload label={t('avatar')} kind="avatar" round value={field.value} onChange={field.onChange} />
            )}
          />
          <Controller
            control={control}
            name="coverPath"
            render={({ field }) => (
              <ImageUpload
                label={t('cover')}
                kind="cover"
                aspect="16/9"
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        </div>

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-2 text-sm font-medium">{t('socials')}</legend>
          {SOCIALS.map((key) => (
            <FormField
              key={key}
              id={key}
              type="url"
              inputMode="url"
              autoCapitalize="none"
              placeholder="https://"
              label={t(key)}
              error={errors.socials?.[key] ? 'invalid' : undefined}
              {...register(`socials.${key}`)}
            />
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          <Label htmlFor="brandColor">{t('brandColor')}</Label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label={t('brandColor')}
              value={color.toLowerCase()}
              onChange={(e) => setValue('brandColor', e.target.value.toUpperCase(), { shouldDirty: true })}
              className="h-11 w-14 cursor-pointer rounded-lg border bg-card p-1"
            />
            <input
              id="brandColor"
              className="h-11 w-32 rounded-lg border border-input bg-card px-3 font-mono text-base"
              autoCapitalize="none"
              aria-describedby="brandColor-hint"
              aria-invalid={Boolean(errors.brandColor)}
              {...register('brandColor')}
            />
          </div>
          <p id="brandColor-hint" className="text-xs text-muted-foreground">
            {t('brandColorHint')}
          </p>
          {errors.brandColor?.message && (
            <p role="alert" className="text-xs text-destructive">
              {tErrors(errors.brandColor.message)}
            </p>
          )}
        </div>

        {result && !result.ok && (
          <p role="alert" className="text-sm text-destructive">
            {tErrors(result.error ?? 'generic')}
          </p>
        )}
        {result?.ok && (
          <p role="status" className="text-sm text-success">
            {tCommon('saved')}
          </p>
        )}
        <div className="sticky bottom-20 z-20 lg:bottom-4">
          <Button type="submit" size="lg" className="w-full shadow-card sm:w-auto" disabled={pending}>
            {tCommon('save')}
          </Button>
        </div>
      </form>

      <aside aria-label={t('livePreview')} className="lg:sticky lg:top-6 lg:self-start">
        <p className="mb-2 text-sm font-medium text-muted-foreground">{t('livePreview')}</p>
        <div className="overflow-hidden rounded-xl bg-background pb-6 shadow-card">
          <CreatorHeader
            headingLevel={2}
            creator={{
              handle: values.handle,
              displayName: values.displayName || '—',
              bio: values.bio || null,
              avatarPath: values.avatarPath,
              coverPath: values.coverPath,
              socials: values.socials,
            }}
          />
          <div className="mt-4 flex justify-center">
            {/* Looks like the storefront's buttons (brand colour), so it must work like one: it opens
                the saved storefront in a new tab, keeping unsaved edits here. */}
            <a
              href={`/@${initial.handle}`}
              target="_blank"
              rel="noopener"
              className="inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold text-white focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              style={{ backgroundColor: accessibleOnWhite(color) }}
            >
              {t('openStorefront')}
            </a>
          </div>
        </div>
      </aside>
    </div>
  )
}

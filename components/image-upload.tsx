'use client'

import { useId, useRef, useState, useTransition, type ClipboardEvent, type DragEvent } from 'react'
import { useTranslations } from 'next-intl'
import { ImagePlus } from 'lucide-react'
import { uploadImage } from '@/app/[locale]/studio/actions'
import { RecipePhoto } from '@/components/recipe/recipe-photo'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// JPEG/PNG/WebP only: iOS then converts HEIC photos to JPEG before upload (DECISIONS D13).
const ACCEPT = 'image/jpeg,image/png,image/webp'

type Props = {
  label: string
  kind: 'recipe' | 'product' | 'avatar' | 'cover'
  value: string | null
  onChange: (path: string | null) => void
  aspect?: '4/5' | '16/9' | '1/1'
  /** Profile photo: a round thumbnail with the buttons beside it. */
  round?: boolean
  className?: string
}

/** Choose, drop or paste a photo. Uploads immediately and returns the stored path. */
export function ImageUpload({ label, kind, value, onChange, aspect = '4/5', round = false, className }: Props) {
  const t = useTranslations()
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  function upload(file: File | undefined | null) {
    if (!file) return
    setError(null)
    startTransition(async () => {
      const form = new FormData()
      form.set('kind', kind)
      form.set('file', file)
      const result = await uploadImage(form)
      if (result.ok) onChange(result.data ?? null)
      else setError(result.error)
    })
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    upload(e.dataTransfer.files[0])
  }
  const onPaste = (e: ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (file) {
      e.preventDefault()
      upload(file)
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <div className={cn('flex flex-col gap-2', round && 'flex-row items-center gap-4')}>
        <div
          tabIndex={0}
          onPaste={onPaste}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          aria-busy={pending}
          className={cn(
            'relative overflow-hidden rounded-lg border-2 border-dashed border-input focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            round && 'size-24 shrink-0 rounded-full',
            value && 'border-solid border-transparent',
            dragging && 'border-primary',
          )}
        >
          {value ? (
            <RecipePhoto
              path={value}
              alt=""
              aspect={round ? '1/1' : aspect}
              sizes={round ? '96px' : '(min-width: 1024px) 400px, 100vw'}
            />
          ) : (
            <div
              className={cn(
                'grid place-items-center gap-2 text-center text-sm text-muted-foreground',
                round ? 'size-full' : 'p-6',
              )}
              style={round ? undefined : { aspectRatio: aspect }}
            >
              <ImagePlus aria-hidden className={round ? 'size-6' : 'size-8'} />
              {!round && t('image.dropHint')}
            </div>
          )}
          {pending && (
            <div
              className="absolute inset-0 grid place-items-center bg-background/70 text-sm font-medium"
              role="status"
            >
              {t('image.uploading')}
            </div>
          )}
        </div>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            upload(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <div className={cn('flex flex-wrap gap-2', round && 'flex-col items-start')}>
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => input.current?.click()}>
            {value ? t('image.replace') : t('image.choose')}
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => onChange(null)}>
              {t('image.remove')}
            </Button>
          )}
          {round && !value && <p className="text-xs text-muted-foreground">{t('image.dropHint')}</p>}
        </div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {t(`errors.${error}`)}
        </p>
      )}
    </div>
  )
}

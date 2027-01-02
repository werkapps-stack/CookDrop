'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { Sparkles } from 'lucide-react'
import { importRecipeAction } from '@/app/[locale]/studio/actions'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { CAPTION_MAX, type RecipeDraft } from '@/lib/recipes/ai-draft'

/**
 * "Fill from a caption" (spec: AI recipe import; DECISIONS D30). Sends the pasted text, then hands
 * the draft to the editor, which fills its fields and autosaves.
 */
export function ImportPanel({
  enabled,
  open,
  reelUrl,
  hasContent,
  onDraft,
}: {
  enabled: boolean
  open: boolean
  reelUrl: () => string
  hasContent: () => boolean
  onDraft: (draft: RecipeDraft) => void
}) {
  const t = useTranslations('recipeEditor.import')
  const tErrors = useTranslations('errors')
  const [caption, setCaption] = useState('')
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ ok: true; review: number } | { ok: false; error: string } | null>(null)

  const run = () => {
    if (hasContent() && !confirm(t('replaceConfirm'))) return
    setResult(null)
    startTransition(async () => {
      const res = await importRecipeAction({ caption, reelUrl: reelUrl() })
      if (!res.ok) return setResult({ ok: false, error: res.error })
      onDraft(res.data!)
      setResult({ ok: true, review: res.data!.review.length })
      setCaption('')
    })
  }

  return (
    <details open={open} className="group rounded-lg bg-card p-4 shadow-card" data-testid="import-panel">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <Sparkles aria-hidden className="size-5 text-primary" />
        {t('title')}
      </summary>
      {!enabled ? (
        <p className="mt-2 text-sm text-muted-foreground">{t('unavailable')}</p>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <Label htmlFor="caption">{t('caption')}</Label>
          <Textarea
            id="caption"
            rows={6}
            maxLength={CAPTION_MAX}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            aria-describedby="caption-hint"
            disabled={pending}
          />
          <p id="caption-hint" className="text-xs text-muted-foreground">
            {t('hint')}
          </p>
          <Button type="button" onClick={run} disabled={pending || !caption.trim()} className="self-start">
            {pending ? t('working') : t('run')}
          </Button>
          <p role="status" className="text-sm">
            {pending && t('wait')}
            {result?.ok && (result.review > 0 ? t('doneReview', { count: result.review }) : t('done'))}
          </p>
          {result && !result.ok && (
            <p role="alert" className="text-sm text-destructive">
              {tErrors(result.error)}
            </p>
          )}
        </div>
      )}
    </details>
  )
}

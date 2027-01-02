'use client'

import { useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { setLanguageAction } from '@/app/actions/language'
import { cn } from '@/lib/utils'

const NAMES = { en: 'English', de: 'Deutsch' } as const

/**
 * "English · Deutsch" in every footer (DECISIONS D33). Each name is written in its own language,
 * so it's findable whichever language the page is in. `withAuto` adds "Automatic" (account page).
 */
export function LanguageSwitch({ withAuto = false, current }: { withAuto?: boolean; current?: string }) {
  const t = useTranslations('language')
  const locale = useLocale()
  const selected = current ?? locale
  const [pending, start] = useTransition()
  const choose = (value: string) =>
    start(async () => {
      const data = new FormData()
      data.set('locale', value)
      await setLanguageAction(data)
      window.location.reload()
    })
  const options: [string, string][] = [
    ...(withAuto ? ([['auto', t('auto')]] as [string, string][]) : []),
    ['en', NAMES.en],
    ['de', NAMES.de],
  ]
  return (
    <div role="group" aria-label={t('label')} className="flex flex-wrap items-center justify-center gap-1 text-sm">
      {options.map(([value, name]) => (
        <button
          key={value}
          type="button"
          lang={value === 'auto' ? undefined : value}
          aria-pressed={selected === value}
          disabled={pending}
          onClick={() => choose(value)}
          className={cn(
            'min-h-11 rounded-md px-2 underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            selected === value ? 'font-semibold text-foreground' : 'text-muted-foreground',
          )}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

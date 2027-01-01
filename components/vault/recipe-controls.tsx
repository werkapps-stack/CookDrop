'use client'

import { useTranslations } from 'next-intl'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_SERVINGS, MIN_SERVINGS } from '@/lib/recipes/scale'
import type { UnitSystem } from '@/lib/recipes/units'
import { cn } from '@/lib/utils'

/** Spec: − / number / +, range 1–50. */
export function ServingsStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const t = useTranslations('vault')
  return (
    <div role="group" aria-label={t('servings')} className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={t('fewer')}
        disabled={value <= MIN_SERVINGS}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden />
      </Button>
      <output aria-live="polite" className="min-w-24 text-center text-sm font-semibold tabular-nums">
        {t('servingsCount', { count: value })}
      </output>
      <Button
        variant="outline"
        size="icon"
        aria-label={t('more')}
        disabled={value >= MAX_SERVINGS}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  )
}

/** Spec: segmented control "Metric / US". */
export function UnitToggle({ value, onChange }: { value: UnitSystem; onChange: (s: UnitSystem) => void }) {
  const t = useTranslations('vault')
  return (
    <div role="radiogroup" aria-label={t('units')} className="flex rounded-full bg-muted p-1">
      {(['metric', 'us'] as const).map((system) => (
        <button
          key={system}
          type="button"
          role="radio"
          aria-checked={value === system}
          onClick={() => onChange(system)}
          className={cn(
            'h-9 min-w-16 rounded-full px-4 text-sm font-medium text-muted-foreground',
            'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            'aria-checked:bg-card aria-checked:text-foreground aria-checked:shadow-card',
          )}
        >
          {t(system)}
        </button>
      ))}
    </div>
  )
}

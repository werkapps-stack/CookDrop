'use client'

import { useRef, useState, useTransition } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { TIME_LIMITS } from '@/lib/schemas/search'
import { cn } from '@/lib/utils'

const MAX_TAGS = 12

/**
 * Search box, filter chips (time, diet, tags) and sort. Everything lives in the URL, so results
 * are rendered on the server, survive a reload and can be shared; typing waits 200 ms (spec).
 */
export function RecipeSearch({ diets, tags }: { diets: string[]; tags: string[] }) {
  const t = useTranslations('search')
  const tDiets = useTranslations('diets')
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [q, setQ] = useState(params.get('q') ?? '')
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    const query = next.toString()
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }))
  }

  const type = (value: string) => {
    setQ(value)
    clearTimeout(typing.current)
    typing.current = setTimeout(() => set('q', value.trim() || null), 200)
  }

  const chip = (key: string, value: string, label: string) => {
    const on = params.get(key) === value
    return (
      <button
        key={`${key}-${value}`}
        type="button"
        aria-pressed={on}
        onClick={() => set(key, on ? null : value)}
        className={cn(
          'h-9 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap',
          'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
          'aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground',
        )}
      >
        {label}
      </button>
    )
  }

  return (
    <div role="search" aria-busy={pending} className="flex flex-col gap-3">
      <label className="relative">
        <span className="sr-only">{t('label')}</span>
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={q}
          onChange={(e) => type(e.target.value)}
          placeholder={t('placeholder')}
          enterKeyHint="search"
          className="pl-10"
        />
      </label>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {TIME_LIMITS.map((m) => chip('time', String(m), t('under', { minutes: m })))}
        {diets.map((d) => chip('diet', d, tDiets(d)))}
        {tags.slice(0, MAX_TAGS).map((tag) => chip('tag', tag, `#${tag}`))}
      </div>
      <label className="flex items-center gap-2 self-end text-sm text-muted-foreground">
        {t('sort')}
        <select
          value={params.get('sort') ?? 'newest'}
          onChange={(e) => set('sort', e.target.value === 'newest' ? null : e.target.value)}
          className="h-9 rounded-full border bg-background px-3 text-sm text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <option value="newest">{t('newest')}</option>
          <option value="quickest">{t('quickest')}</option>
        </select>
      </label>
    </div>
  )
}

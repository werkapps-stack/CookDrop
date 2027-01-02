'use client'

import { useOptimistic, useState, useTransition } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { Copy } from 'lucide-react'
import { checkShoppingItem, clearCheckedShoppingItems } from '@/app/actions/vault'
import { Button, buttonVariants } from '@/components/ui/button'
import { formatRounded } from '@/lib/recipes/scale'
import { unitLabel } from '@/lib/recipes/units'
import { groupByAisle } from '@/lib/recipes/shopping'

type Item = { id: string; item: string; amount: number | null; unit: string; checked: boolean }

const label = (i: Item, locale: string) =>
  [formatRounded(i, locale), unitLabel(i.unit, locale), i.item].filter(Boolean).join(' ')

/** Check off, clear checked, share as plain text (spec). Ticks show at once and are saved in the background. */
export function ShoppingList({ items }: { items: Item[] }) {
  const t = useTranslations('shoppingList')
  const locale = useLocale()
  const [shown, setChecked] = useOptimistic(items, (list, change: { id: string; checked: boolean }) =>
    list.map((i) => (i.id === change.id ? { ...i, checked: change.checked } : i)),
  )
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)
  const groups = groupByAisle(shown)

  if (items.length === 0)
    return (
      <section className="rounded-xl bg-card p-8 text-center shadow-card">
        <h2 className="text-xl">{t('emptyTitle')}</h2>
        <p className="mt-2 text-muted-foreground">{t('emptyBody')}</p>
        <Link href="/library" className={buttonVariants({ className: 'mt-6' })}>
          {t('emptyAction')}
        </Link>
      </section>
    )

  function toggle(id: string, checked: boolean) {
    startTransition(async () => {
      setChecked({ id, checked })
      await checkShoppingItem(id, checked)
    })
  }

  async function share() {
    const text = groups
      .map((g) => [t(`aisles.${g.aisle}`), ...g.items.filter((i) => !i.checked).map((i) => `- ${label(i, locale)}`)])
      .filter((lines) => lines.length > 1)
      .map((lines) => lines.join('\n'))
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={share}>
          <Copy aria-hidden />
          {t('share')}
        </Button>
        <Button
          variant="ghost"
          disabled={pending || !shown.some((i) => i.checked)}
          onClick={() =>
            startTransition(async () => {
              await clearCheckedShoppingItems()
            })
          }
        >
          {t('clearChecked')}
        </Button>
        <p role="status" className="self-center text-sm text-muted-foreground">
          {copied ? t('copied') : ''}
        </p>
      </div>
      {groups.map((g) => (
        <section key={g.aisle} aria-labelledby={`aisle-${g.aisle}`}>
          <h2 id={`aisle-${g.aisle}`} className="mb-1 font-sans text-sm font-semibold text-muted-foreground">
            {t(`aisles.${g.aisle}`)}
          </h2>
          <ul className="divide-y divide-border rounded-xl bg-card px-4 shadow-card">
            {g.items.map((i) => (
              <li key={i.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 has-checked:text-muted-foreground has-checked:line-through">
                  <input
                    type="checkbox"
                    checked={i.checked}
                    onChange={(e) => toggle(i.id, e.target.checked)}
                    className="size-5 shrink-0 accent-primary"
                  />
                  <span>
                    {(i.amount !== null || i.unit) && (
                      <span className="font-semibold tabular-nums">
                        {[formatRounded(i, locale), unitLabel(i.unit, locale)].filter(Boolean).join(' ')}{' '}
                      </span>
                    )}
                    {i.item}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

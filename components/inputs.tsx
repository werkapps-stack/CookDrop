'use client'

import { useState, type ComponentProps } from 'react'
import { Input } from '@/components/ui/input'
import { formatAmount, parseAmount } from '@/lib/recipes/amount'
import { parsePrice } from '@/lib/schemas/product'

type Base = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'>

/**
 * Text while typing, a value when done. Shows `format(value)` until focused, then keeps the
 * typed text until blur, so "1 1/2" isn't rewritten mid-keystroke.
 */
function ParsedInput<T>({
  value,
  onChange,
  parse,
  format,
  ...props
}: Base & { value: T; onChange: (v: T) => void; parse: (text: string) => T; format: (v: T) => string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      {...props}
      value={draft ?? format(value)}
      onFocus={(e) => {
        setDraft(format(value))
        props.onFocus?.(e)
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        if (draft !== null) onChange(parse(draft))
        setDraft(null)
        props.onBlur?.(e)
      }}
    />
  )
}

/** Accepts "1/2", "1 1/2", "0,5", "½". */
export function AmountInput(props: Base & { value: number | null; onChange: (v: number | null) => void }) {
  return <ParsedInput {...props} inputMode="decimal" parse={parseAmount} format={formatAmount} />
}

/** Whole number or empty (null). */
export function NumberInput({
  min = 0,
  max,
  ...props
}: Base & { value: number | null; onChange: (v: number | null) => void; min?: number; max: number }) {
  const parse = (text: string) => {
    const n = Number.parseInt(text, 10)
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null
  }
  return <ParsedInput {...props} inputMode="numeric" parse={parse} format={(v) => (v === null ? '' : String(v))} />
}

/** "pasta, quick" ↔ ['pasta', 'quick'] */
export function TagsInput(props: Base & { value: string[]; onChange: (v: string[]) => void }) {
  const parse = (text: string) => [
    ...new Set(
      text
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
  return <ParsedInput {...props} parse={parse} format={(v) => v.join(', ')} />
}

/** Euros in, cents out. Unreadable input keeps the previous price. */
export function PriceInput(props: Base & { value: number; onChange: (cents: number) => void }) {
  const format = (cents: number) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))
  return <ParsedInput {...props} inputMode="decimal" parse={(t) => parsePrice(t) ?? props.value} format={format} />
}

import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A 1–5 rating as stars. The label is read out; the icons are decoration. */
export function Stars({ rating, label, className }: { rating: number; label: string; className?: string }) {
  const full = Math.round(rating)
  return (
    <span role="img" aria-label={label} className={cn('inline-flex gap-0.5 text-primary', className)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn('size-4', n <= full ? 'fill-current' : 'text-border')} />
      ))}
    </span>
  )
}

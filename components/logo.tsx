import { APP_NAME } from '@/lib/config'
import { cn } from '@/lib/utils'

/**
 * The pan mark: a disc and handle in the text colour, the "C" in brand orange. Using currentColor
 * gives the dark-on-cream logo in light mode and the cream-on-dark one in dark mode from one shape.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 284 200" aria-hidden className={cn('h-[1em] w-auto shrink-0', className)}>
      <circle cx="100" cy="100" r="100" fill="currentColor" />
      <path d="M100 100H268" stroke="currentColor" strokeWidth="32" strokeLinecap="round" />
      <path
        d="M136.77 63.23A52 52 0 1 0 136.77 136.77"
        fill="none"
        stroke="var(--color-brand)"
        strokeWidth="26"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Mark + "cookdrop" wordmark. Size it with a text size class; everything scales from the font size. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label={APP_NAME}
      className={cn('inline-flex items-center gap-[0.3em] font-heading leading-none font-black', className)}
    >
      <LogoMark className="h-[0.79em]" />
      <span aria-hidden className="logo-wordmark">
        cook<span className="text-brand">drop</span>
      </span>
    </span>
  )
}

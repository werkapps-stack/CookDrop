import { APP_NAME } from '@/lib/config'
import { cn } from '@/lib/utils'

/**
 * The "C in a pan" mark (brand spec, concept E). The pan takes the text colour, so the light (ink),
 * dark (cream) and on-tomato (white) variants are just a text colour; the C is always tomato.
 * `small` is the heavier geometry for sizes under 24 px.
 */
const GEOMETRY = {
  standard: {
    pan: { cx: 46, cy: 60, r: 38 },
    handle: { x: 80, y: 54, width: 36, height: 12, rx: 6 },
    c: { d: 'M60.1 45.9A20 20 0 1 0 60.1 74.1', strokeWidth: 10 },
  },
  small: {
    pan: { cx: 46, cy: 60, r: 40 },
    handle: { x: 80, y: 52, width: 38, height: 16, rx: 8 },
    c: { d: 'M59.4 46.6A19 19 0 1 0 59.4 73.4', strokeWidth: 14 },
  },
} as const

export function LogoMark({ small = false, className }: { small?: boolean; className?: string }) {
  const g = GEOMETRY[small ? 'small' : 'standard']
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={cn('size-[1.3em] shrink-0', className)}>
      <circle {...g.pan} fill="currentColor" />
      <rect {...g.handle} fill="currentColor" />
      <path d={g.c.d} fill="none" stroke="var(--color-brand)" strokeWidth={g.c.strokeWidth} strokeLinecap="round" />
    </svg>
  )
}

/**
 * Icon + lowercase wordmark. Set the size with a font size: the icon is 1.3× and the gap 0.28× of it.
 * `suffix` adds ".app" for places that show the web address (footers, emails). Pass `small` below
 * an 18.5 px font size (icon under 24 px).
 */
export function Logo({
  suffix = false,
  small = false,
  className,
}: {
  suffix?: boolean
  small?: boolean
  className?: string
}) {
  return (
    <span
      role="img"
      aria-label={suffix ? `${APP_NAME.toLowerCase()}.app` : APP_NAME}
      className={cn(
        'inline-flex items-center gap-[0.28em] font-heading leading-none font-bold tracking-[-0.02em]',
        className,
      )}
    >
      <LogoMark small={small} />
      <span aria-hidden>
        cook<span className="text-brand">drop</span>
        {suffix && <span className="text-logo-suffix">.app</span>}
      </span>
    </span>
  )
}

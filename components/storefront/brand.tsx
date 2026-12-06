import type { CSSProperties, ReactNode } from 'react'
import { accessibleOnWhite } from '@/lib/color'

/** Applies a creator's brand colour to buttons and links below it, darkened to keep AA contrast. */
export function Brand({ color, children }: { color: string; children: ReactNode }) {
  return (
    <div
      className="flex flex-1 flex-col"
      style={{ '--primary': accessibleOnWhite(color), '--ring': accessibleOnWhite(color) } as CSSProperties}
    >
      {children}
    </div>
  )
}

export function PublicSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1" aria-busy="true">
      <div className="aspect-[3/1] w-full animate-pulse bg-muted" />
      <div className="mx-auto -mt-10 size-20 animate-pulse rounded-full border-4 border-background bg-muted" />
      <div className="mx-auto mt-4 h-7 w-1/2 animate-pulse rounded-lg bg-muted" />
    </div>
  )
}

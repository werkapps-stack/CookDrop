import type { ReactNode } from 'react'

/** Narrow, centred column used by auth and onboarding screens. */
export function NarrowPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl">{title}</h1>
        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
      </header>
      {children}
    </main>
  )
}

export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md flex-1 px-4 py-12" aria-busy="true">
      <div className="h-8 w-2/3 animate-pulse rounded-lg bg-muted" />
      <div className="mt-4 h-5 w-full animate-pulse rounded-lg bg-muted" />
      <div className="mt-8 h-11 w-full animate-pulse rounded-lg bg-muted" />
    </div>
  )
}

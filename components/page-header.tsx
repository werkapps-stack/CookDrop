import type { ReactNode } from 'react'

/** Top of a studio page: title, optional action on the right. */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <h1 className="text-2xl">{title}</h1>
      {action}
    </header>
  )
}

export function StudioPage({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className={`mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-6 lg:px-8 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}>
      {children}
    </main>
  )
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl bg-card p-8 text-center shadow-card">
      <h2 className="text-xl">{title}</h2>
      <p className="max-w-sm text-muted-foreground">{body}</p>
      {action}
    </section>
  )
}

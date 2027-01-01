import type { ReactNode } from 'react'
import Link from 'next/link'
import { LegalLinks } from '@/components/legal-links'
import { Logo } from '@/components/logo'
import { cn } from '@/lib/utils'

const focusRing = 'rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

/** Top bar for the app's own pages: the logo links home, `children` sit on the right. */
export function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 pt-[env(safe-area-inset-top)]">
      {/* Brand spec: 22 px lockup on mobile, 26 px from 1024 px; py keeps half the icon's height clear. */}
      <Link href="/" className={cn('-mx-1 my-3 px-1 py-2 text-[22px] lg:text-[26px]', focusRing)}>
        <Logo />
      </Link>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </header>
  )
}

/** Footer for the app's own pages: the 18 px lockup with the web address. */
export function SiteFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 px-4 py-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <Link href="/" className={cn('-mx-1 px-1 py-1 text-[18px] text-foreground', focusRing)}>
          <Logo suffix small />
        </Link>
        {children}
        <LegalLinks />
      </div>
    </footer>
  )
}

/** Narrow, centred column used by auth and onboarding screens. */
export function NarrowPage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 px-4 pt-6 pb-12 md:pt-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl">{title}</h1>
          {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
        </header>
        {children}
      </main>
    </>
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

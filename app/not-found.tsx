import Link from 'next/link'
import { SiteHeader } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-12">
        <h1 className="text-2xl">Nothing here</h1>
        <p className="text-muted-foreground">This page doesn&apos;t exist or has moved.</p>
        <Link href="/" className={buttonVariants({})}>
          Go home
        </Link>
      </main>
    </>
  )
}

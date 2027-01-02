import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { SiteHeader } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'

export default async function NotFound() {
  const t = await getTranslations('notFound')
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-12">
        <h1 className="text-2xl">{t('title')}</h1>
        <p className="text-muted-foreground">{t('body')}</p>
        <Link href="/" className={buttonVariants({})}>
          {t('home')}
        </Link>
      </main>
    </>
  )
}

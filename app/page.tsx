import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { buttonVariants } from '@/components/ui/button'
import { APP_NAME } from '@/lib/config'

/** M1 placeholder landing; the real marketing page comes later. */
export default async function HomePage() {
  const t = await getTranslations()
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <p className="font-heading text-xl font-bold text-brand">{APP_NAME}</p>
      <h1 className="text-2xl md:text-[44px] md:leading-tight">{t('home.title')}</h1>
      <p className="text-muted-foreground">{t('home.subtitle')}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href="/studio/onboarding" className={buttonVariants({ size: 'lg' })}>
          {t('home.cta')}
        </Link>
        <Link href="/login" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
          {t('common.logIn')}
        </Link>
      </div>
    </main>
  )
}

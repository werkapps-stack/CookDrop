import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { BookOpenText, Link2, Wallet } from 'lucide-react'
import { SiteFooter, SiteHeader } from '@/components/page-shell'
import { buttonVariants } from '@/components/ui/button'

const FEATURES = [
  { key: 'storefront', icon: Link2 },
  { key: 'app', icon: BookOpenText },
  { key: 'payouts', icon: Wallet },
] as const

/** M1 placeholder landing; the real marketing page comes later. */
export default async function HomePage() {
  const t = await getTranslations()
  return (
    <>
      <SiteHeader>
        <Link href="/login" className={buttonVariants({ variant: 'ghost' })}>
          {t('common.logIn')}
        </Link>
      </SiteHeader>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-14 px-4 pt-10 pb-16 md:gap-20 md:pt-20">
        <section className="flex max-w-2xl flex-col gap-6">
          <h1 className="text-[34px] leading-[1.1] md:text-[56px]">{t('home.title')}</h1>
          <p className="text-lg text-muted-foreground md:text-xl">{t('home.subtitle')}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/studio/onboarding" className={buttonVariants({ size: 'lg' })}>
              {t('home.cta')}
            </Link>
            <Link href="/login" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
              {t('common.logIn')}
            </Link>
          </div>
        </section>
        <ul className="grid gap-4 md:grid-cols-3">
          {FEATURES.map(({ key, icon: Icon }) => (
            <li key={key} className="flex flex-col gap-3 rounded-xl bg-card p-6 shadow-card">
              <span className="flex size-11 items-center justify-center rounded-full bg-muted text-primary">
                <Icon aria-hidden className="size-5" />
              </span>
              <h2 className="text-xl">{t(`home.features.${key}.title`)}</h2>
              <p className="text-muted-foreground">{t(`home.features.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter>
        <p>{t('home.footer')}</p>
      </SiteFooter>
    </>
  )
}

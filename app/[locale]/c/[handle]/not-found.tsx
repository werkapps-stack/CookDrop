import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { buttonVariants } from '@/components/ui/button'

export default function StorefrontNotFound() {
  const t = useTranslations('storefront')
  const tCommon = useTranslations('common')
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-4 py-12">
      <h1 className="text-2xl">{t('notFoundTitle')}</h1>
      <p className="text-muted-foreground">{t('notFoundBody')}</p>
      <Link href="/" className={buttonVariants()}>
        {tCommon('home')}
      </Link>
    </main>
  )
}

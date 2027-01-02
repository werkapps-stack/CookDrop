import type { Metadata, Viewport } from 'next'
import { Fraunces, Inter } from 'next/font/google'
import { notFound } from 'next/navigation'
import { locale as rootLocale } from 'next/root-params'
import { NextIntlClientProvider } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { Analytics } from '@/components/analytics'
import { APP_NAME } from '@/lib/config'
import { isLocale, LOCALES } from '@/lib/i18n/locale'
import '../globals.css'

const inter = Inter({ variable: '--font-inter', subsets: ['latin'], weight: ['400', '500', '600'] })
// Variable font with the optical-size axis: headings and the wordmark size their letterforms to fit.
const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'], axes: ['opsz'] })

/** One prerendered copy per language; proxy.ts picks which one a visitor gets (D33). */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }))
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta')
  return {
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: t('description'),
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  }
}

export const viewport: Viewport = {
  themeColor: '#FBF8F3',
  viewportFit: 'cover',
}

export default async function RootLayout({ children }: LayoutProps<'/[locale]'>) {
  const locale = await rootLocale()
  if (!isLocale(locale)) notFound()
  return (
    <html lang={locale} className={`${inter.variable} ${fraunces.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  )
}

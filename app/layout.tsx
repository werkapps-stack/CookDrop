import type { Metadata, Viewport } from 'next'
import { Fraunces, Inter } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getTranslations } from 'next-intl/server'
import { Analytics } from '@/components/analytics'
import { APP_NAME } from '@/lib/config'
import './globals.css'

const inter = Inter({ variable: '--font-inter', subsets: ['latin'], weight: ['400', '500', '600'] })
// Variable font: headings use 600–700, the wordmark 900 with the SOFT axis (components/logo.tsx).
const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'], axes: ['SOFT', 'opsz'] })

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

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const locale = await getLocale()
  return (
    <html lang={locale} className={`${inter.variable} ${fraunces.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <Analytics />
      </body>
    </html>
  )
}

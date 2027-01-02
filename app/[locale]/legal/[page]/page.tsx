import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getFormatter, getTranslations } from 'next-intl/server'
import { SiteFooter, SiteHeader } from '@/components/page-shell'
import { APP_NAME, LEGAL, LEGAL_IS_DRAFT } from '@/lib/config'

/** The four legal pages (spec: Legal pages; DECISIONS D27). Static: text from messages, details from LEGAL. */
const LEGAL_PAGES = {
  imprint: 'imprint',
  privacy: 'privacy',
  terms: 'terms',
  'creator-terms': 'creatorTerms',
} as const
type Slug = keyof typeof LEGAL_PAGES
const isSlug = (page: string): page is Slug => page in LEGAL_PAGES

type Section = { h: string; p: string[] }

/** `{owner}`, `{email}`… become the business details; anything unknown stays as written. */
const FIELDS: Record<string, string> = { ...LEGAL, app: APP_NAME }
const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, key: string) => FIELDS[key] ?? match)

export function generateStaticParams() {
  return Object.keys(LEGAL_PAGES).map((page) => ({ page }))
}

export async function generateMetadata({ params }: PageProps<'/[locale]/legal/[page]'>): Promise<Metadata> {
  const { page } = await params
  if (!isSlug(page)) return {}
  return { title: (await getTranslations('legal'))(`${LEGAL_PAGES[page]}.title`) }
}

export default async function LegalPage({ params }: PageProps<'/[locale]/legal/[page]'>) {
  const { page } = await params
  if (!isSlug(page)) notFound()
  const t = await getTranslations('legal')
  const format = await getFormatter()
  const key = LEGAL_PAGES[page]
  const sections = t.raw(`${key}.sections`) as Section[]
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-4 pt-6 pb-12 md:pt-12">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl">{t(`${key}.title`)}</h1>
          <p className="text-sm text-muted-foreground">
            {t('updated', {
              date: format.dateTime(new Date(`${LEGAL.updated}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' }),
            })}
          </p>
          {LEGAL_IS_DRAFT && (
            <p role="note" className="rounded-lg bg-muted p-3 text-sm">
              {t('draft')}
            </p>
          )}
        </header>
        {sections.map((section) => (
          <section key={section.h} className="flex flex-col gap-3">
            <h2 className="text-xl">{fill(section.h)}</h2>
            {section.p.map((text) => (
              <p key={text} className="leading-relaxed">
                {fill(text)}
              </p>
            ))}
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  )
}

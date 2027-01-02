import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { LanguageSwitch } from '@/components/language-switch'

const LINKS = [
  ['imprint', '/legal/imprint'],
  ['privacy', '/legal/privacy'],
  ['terms', '/legal/terms'],
  ['creatorTerms', '/legal/creator-terms'],
] as const

/**
 * Legal links and the language switch for every footer (spec: Legal pages). `reportPath` adds "Report this content" for
 * that page (DSA notice, DECISIONS D27).
 */
export async function LegalLinks({ reportPath }: { reportPath?: string }) {
  const t = await getTranslations('legal.nav')
  const link =
    'rounded-md px-1 py-1 underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'
  return (
    <div className="flex flex-col items-center gap-1">
      <nav aria-label={t('label')}>
        <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {LINKS.map(([key, href]) => (
            <li key={key}>
              <Link href={href} className={link}>
                {t(key)}
              </Link>
            </li>
          ))}
          {reportPath && (
            <li>
              <Link href={`/report?path=${encodeURIComponent(reportPath)}`} className={link}>
                {t('report')}
              </Link>
            </li>
          )}
        </ul>
      </nav>
      <LanguageSwitch />
    </div>
  )
}

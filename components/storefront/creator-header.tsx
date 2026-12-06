import Image from 'next/image'
import { useTranslations } from 'next-intl'
import { assetUrl } from '@/lib/assets'

export type PublicCreator = {
  handle: string
  displayName: string
  bio: string | null
  avatarPath: string | null
  coverPath: string | null
  socials: Partial<Record<(typeof SOCIALS)[number], string>>
}

const SOCIALS = ['instagram', 'tiktok', 'youtube', 'website'] as const

/** Cover, avatar, name, bio and social links. Used on the storefront and in the profile preview. */
export function CreatorHeader({ creator, headingLevel = 1 }: { creator: PublicCreator; headingLevel?: 1 | 2 }) {
  const t = useTranslations('profile')
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  const cover = assetUrl(creator.coverPath)
  const avatar = assetUrl(creator.avatarPath)
  const links = SOCIALS.filter((key) => creator.socials[key])

  return (
    <header className="flex flex-col">
      <div className="relative aspect-[3/1] w-full overflow-hidden bg-muted sm:rounded-b-xl">
        {cover && (
          <Image src={cover} alt="" fill priority sizes="(min-width: 768px) 768px, 100vw" className="object-cover" />
        )}
      </div>
      <div className="-mt-10 flex flex-col items-center gap-2 px-4 text-center">
        <div className="relative size-20 overflow-hidden rounded-full border-4 border-background bg-muted">
          {avatar ? (
            <Image src={avatar} alt="" fill sizes="80px" className="object-cover" />
          ) : (
            <span aria-hidden className="grid size-full place-items-center font-serif text-2xl">
              {creator.displayName.slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <Heading className="text-2xl">{creator.displayName}</Heading>
        <p className="text-sm text-muted-foreground">@{creator.handle}</p>
        {creator.bio && <p className="max-w-prose text-[15px] whitespace-pre-line">{creator.bio}</p>}
        {links.length > 0 && (
          <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
            {links.map((key) => (
              <li key={key}>
                <a
                  href={creator.socials[key]}
                  target="_blank"
                  rel="me noopener noreferrer nofollow"
                  className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
                >
                  {t(key)}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </header>
  )
}

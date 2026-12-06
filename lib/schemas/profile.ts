import { z } from 'zod'
import { HEX_COLOR } from '@/lib/color'
import { handleSchema } from './creator'

const optionalHttps = z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(300)])

/** Messages are keys under "errors" in messages/*.json. */
export const profileSchema = z.object({
  handle: handleSchema,
  displayName: z.string().trim().min(1, 'displayNameRequired').max(60, 'displayNameRequired'),
  bio: z.string().trim().max(300, 'bioTooLong'),
  avatarPath: z.string().max(200).nullable(),
  coverPath: z.string().max(200).nullable(),
  socials: z.object({
    instagram: optionalHttps,
    tiktok: optionalHttps,
    youtube: optionalHttps,
    website: optionalHttps,
  }),
  brandColor: z.string().regex(HEX_COLOR, 'colorInvalid'),
})
export type ProfileInput = z.input<typeof profileSchema>

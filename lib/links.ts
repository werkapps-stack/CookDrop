import 'server-only'
import { env } from '@/lib/env'

/** Public links creators share (bio, story sticker, DMs). Absolute, so they paste anywhere. */
const base = () => env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')

export const storefrontUrl = (handle: string) => `${base()}/@${handle}`
export const productUrl = (handle: string, productSlug: string) => `${storefrontUrl(handle)}/${productSlug}`
export const recipeUrl = (handle: string, productSlug: string, recipeSlug: string) =>
  `${productUrl(handle, productSlug)}/r/${recipeSlug}`

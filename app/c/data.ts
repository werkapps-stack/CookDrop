import 'server-only'
import { cacheTag } from 'next/cache'
import { getPreviewRecipe, getProductPage, getRecipeTeaser, getStorefront } from '@/lib/dal/public'
import { listPublicReviews } from '@/lib/dal/reviews'
import { tags } from '@/lib/cache-tags'
import { HANDLE_PATTERN } from '@/lib/schemas/creator'
import { SLUG_PATTERN } from '@/lib/slug'

/**
 * Cached loaders for public pages (DECISIONS D13). Tagged by handle (so a "not found" clears
 * when the handle is claimed) and by creator (so studio edits show at once via updateTag).
 * Params come straight from the URL, so they're checked before reaching the database.
 */

const validHandle = (handle: string) => HANDLE_PATTERN.test(handle)
const validSlug = (slug: string) => SLUG_PATTERN.test(slug)

export async function storefrontData(handle: string) {
  'use cache'
  cacheTag(tags.handle(handle))
  if (!validHandle(handle)) return null
  const data = await getStorefront(handle)
  if (data) cacheTag(tags.creator(data.creator.id))
  return data
}

export async function productData(handle: string, slug: string) {
  'use cache'
  cacheTag(tags.handle(handle))
  if (!validHandle(handle) || !validSlug(slug)) return null
  const data = await getProductPage(handle, slug)
  if (data) cacheTag(tags.creator(data.creator.id))
  return data
}

export async function previewData(handle: string, productSlug: string, recipeSlug: string) {
  'use cache'
  cacheTag(tags.handle(handle))
  if (!validHandle(handle) || !validSlug(productSlug) || !validSlug(recipeSlug)) return null
  const data = await getPreviewRecipe(handle, productSlug, recipeSlug)
  if (data) cacheTag(tags.creator(data.creatorId))
  return data
}

export async function teaserData(handle: string, productSlug: string, recipeSlug: string) {
  'use cache'
  cacheTag(tags.handle(handle))
  if (!validHandle(handle) || !validSlug(productSlug) || !validSlug(recipeSlug)) return null
  const data = await getRecipeTeaser(handle, productSlug, recipeSlug)
  if (data) cacheTag(tags.creator(data.creatorId))
  return data
}

/** A product's reviews; `productId` comes from `productData`, never straight from the URL. */
export async function reviewsData(productId: string) {
  'use cache'
  cacheTag(tags.reviews(productId))
  return listPublicReviews(productId)
}

/** URL segment → lookup key. Handles are case-insensitive; "%40" never reaches here (rewrite). */
export const decodeParam = (value: string) => {
  try {
    return decodeURIComponent(value).toLowerCase()
  } catch {
    return ''
  }
}

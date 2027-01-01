/**
 * Cache tags for public pages (DECISIONS D13). Studio actions call `updateTag` with these,
 * so storefront edits show up immediately.
 */
export const tags = {
  /** Everything public about one creator: storefront, product pages, previews. */
  creator: (creatorId: string) => `creator:${creatorId}`,
  /** A handle's lookup, including "not found", so a newly claimed handle goes live at once. */
  handle: (handle: string) => `handle:${handle.toLowerCase()}`,
  /** A product's visible reviews (D29): changed by buyers, the creator's reply and admins. */
  reviews: (productId: string) => `reviews:${productId}`,
}

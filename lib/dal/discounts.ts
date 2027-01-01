import 'server-only'
import { and, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm'
import { discountCodes, orders, products } from '@/db/schema'
import { db } from '@/lib/db'
import type { DiscountCodeInput } from '@/lib/schemas/discount'
import { isChargeable, priceAfterDiscount } from '@/lib/stripe/split'
import type { Owner } from './owner'
import { SOLD_STATUSES } from './sales'

/** A creator's discount codes (DECISIONS D28). This table decides whether a code applies. */

/** Paid orders that used this code since it was made (an older code may have had the same text). */
const uses = sql<number>`(
  select count(*) from ${orders}
  where ${orders.creatorId} = ${discountCodes.creatorId} and ${orders.discountCode} = ${discountCodes.code}
    and ${orders.paidAt} >= ${discountCodes.createdAt} and ${inArray(orders.status, SOLD_STATUSES)}
)`.mapWith(Number)

export async function listOwnCodes(owner: Owner) {
  return db
    .select({
      id: discountCodes.id,
      code: discountCodes.code,
      percentOff: discountCodes.percentOff,
      productTitle: products.title,
      productSlug: products.slug,
      maxRedemptions: discountCodes.maxRedemptions,
      expiresAt: discountCodes.expiresAt,
      active: discountCodes.active,
      uses,
    })
    .from(discountCodes)
    .leftJoin(products, eq(products.id, discountCodes.productId))
    .where(eq(discountCodes.creatorId, owner.id))
    .orderBy(desc(discountCodes.active), desc(discountCodes.createdAt))
}

export type CreateCodeResult = { ok: true } | { ok: false; error: 'notFound' | 'codeTaken' }

/**
 * Takes input parsed by `discountCodeSchema`. Checks the code, asks `makeCoupon` for the Stripe Coupon, then stores both. If the text was taken
 * meanwhile, the coupon is handed to `dropCoupon` so nothing is left behind in Stripe.
 */
export async function createCode(
  owner: Owner,
  input: DiscountCodeInput,
  stripeCalls: {
    makeCoupon: (c: { id: string } & DiscountCodeInput) => Promise<string>
    dropCoupon: (couponId: string) => Promise<void>
  },
): Promise<CreateCodeResult> {
  const code = input
  if (code.productId) {
    const [own] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, code.productId), eq(products.creatorId, owner.id)))
    if (!own) return { ok: false, error: 'notFound' }
  }
  if (await activeCode(owner.id, code.code)) return { ok: false, error: 'codeTaken' }

  const id = crypto.randomUUID()
  const couponId = await stripeCalls.makeCoupon({ id, ...code })
  const [saved] = await db
    .insert(discountCodes)
    .values({
      id,
      creatorId: owner.id,
      productId: code.productId,
      code: code.code,
      percentOff: code.percentOff,
      maxRedemptions: code.maxRedemptions ?? null,
      expiresAt: code.expiresOn ?? null,
      stripeCouponId: couponId,
    })
    .onConflictDoNothing()
    .returning({ id: discountCodes.id })
  if (!saved) {
    await stripeCalls.dropCoupon(couponId)
    return { ok: false, error: 'codeTaken' }
  }
  return { ok: true }
}

async function activeCode(creatorId: string, code: string) {
  const [row] = await db
    .select({ id: discountCodes.id })
    .from(discountCodes)
    .where(and(eq(discountCodes.creatorId, creatorId), eq(discountCodes.code, code), eq(discountCodes.active, true)))
  return row ?? null
}

/** Stops a code at once. Returns its Stripe Coupon so the caller can delete it; null if not theirs. */
export async function deactivateCode(owner: Owner, id: string): Promise<string | null> {
  const [row] = await db
    .update(discountCodes)
    .set({ active: false })
    .where(and(eq(discountCodes.id, id), eq(discountCodes.creatorId, owner.id)))
    .returning({ couponId: discountCodes.stripeCouponId })
  return row?.couponId ?? null
}

export type CodeOffer = { code: string; percentOff: number; couponId: string }

/**
 * The code a buyer typed or followed, if it works on this product right now: active, not expired,
 * for this product or all of the creator's products, not used up, and leaving an amount Stripe can
 * charge. Stripe checks the limit and expiry again when the payment completes.
 */
export async function findOffer(
  product: { id: string; priceCents: number },
  code: string | undefined,
): Promise<CodeOffer | null> {
  if (!code) return null
  const productId = product.id
  const [row] = await db
    .select({
      code: discountCodes.code,
      percentOff: discountCodes.percentOff,
      couponId: discountCodes.stripeCouponId,
      maxRedemptions: discountCodes.maxRedemptions,
      uses,
    })
    .from(discountCodes)
    .innerJoin(products, eq(products.creatorId, discountCodes.creatorId))
    .where(
      and(
        eq(products.id, productId),
        eq(discountCodes.code, code),
        eq(discountCodes.active, true),
        or(isNull(discountCodes.productId), eq(discountCodes.productId, productId)),
        or(isNull(discountCodes.expiresAt), gt(discountCodes.expiresAt, sql`now()`)),
      ),
    )
  if (!row) return null
  if (row.maxRedemptions !== null && row.uses >= row.maxRedemptions) return null
  if (!isChargeable(priceAfterDiscount(product.priceCents, row.percentOff))) return null
  return { code: row.code, percentOff: row.percentOff, couponId: row.couponId }
}

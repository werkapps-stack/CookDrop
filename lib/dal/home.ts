import 'server-only'
import { eq } from 'drizzle-orm'
import { creators } from '@/db/schema'
import { db } from '@/lib/db'

/**
 * Where a signed-in person belongs: the studio if they have a storefront, else their library.
 * The logo, "/", the login page and the magic link all send them here.
 */
export async function homePath(userId: string): Promise<'/studio' | '/library'> {
  const [creator] = await db.select({ id: creators.id }).from(creators).where(eq(creators.userId, userId)).limit(1)
  return creator ? '/studio' : '/library'
}

import 'server-only'
import { and, eq, like, ne, or } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import type { Db } from '@/lib/db'
import { slugify } from '@/lib/slug'

/** What studio DAL functions receive: the signed-in creator from `requireCreator()`. */
export type Owner = { id: string }

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type SluggedTable = PgTable & { id: PgColumn; slug: PgColumn; creatorId: PgColumn }

/** `base`, or `base-2`, `base-3`, … whichever is free for this creator. */
export async function uniqueSlug(tx: Tx | Db, table: SluggedTable, owner: Owner, text: string, excludeId?: string) {
  const base = slugify(text, 'recipe')
  const rows = await tx
    .select({ slug: table.slug })
    .from(table)
    .where(
      and(
        eq(table.creatorId, owner.id),
        or(eq(table.slug, base), like(table.slug, `${base}-%`)),
        excludeId ? ne(table.id, excludeId) : undefined,
      ),
    )
  const taken = new Set(rows.map((r) => r.slug as string))
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

/** Images must come from this creator's own upload folder. */
export const ownsPath = (owner: Owner, path: string | null) => path === null || path.startsWith(`${owner.id}/`)

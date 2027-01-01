import 'server-only'
import { eq } from 'drizzle-orm'
import { aiImports } from '@/db/schema'
import { db } from '@/lib/db'
import type { RecipeDraft } from '@/lib/recipes/ai-draft'
import type { Owner } from './owner'

/** The `ai_imports` log (spec; DECISIONS D30): one row per import, pending until the answer is in. */

export async function startImport(owner: Owner, sourceText: string, sourceUrl: string | null): Promise<string> {
  const [row] = await db
    .insert(aiImports)
    .values({ creatorId: owner.id, sourceText, sourceUrl })
    .returning({ id: aiImports.id })
  return row!.id
}

export async function finishImport(id: string, draft: RecipeDraft | null) {
  await db
    .update(aiImports)
    .set(draft ? { status: 'done', result: draft } : { status: 'failed' })
    .where(eq(aiImports.id, id))
}

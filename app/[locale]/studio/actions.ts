'use server'

import { randomUUID } from 'node:crypto'
import * as Sentry from '@sentry/nextjs'
import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import { after } from 'next/server'
import type { ActionResult } from '@/lib/action-result'
import { aiImportAvailable, draftRecipe } from '@/lib/ai/recipe-import'
import { tags } from '@/lib/cache-tags'
import { finishImport, startImport } from '@/lib/dal/ai-imports'
import { requireCreator } from '@/lib/dal/creators'
import { deleteDraftProduct, saveProduct, setProductStatus } from '@/lib/dal/products'
import { saveProfile } from '@/lib/dal/profile'
import { rateLimit } from '@/lib/dal/rate-limit'
import { createRecipe, deleteRecipe, saveRecipe } from '@/lib/dal/recipes'
import { recordUpload, sweepUploads } from '@/lib/dal/uploads'
import { toWebp } from '@/lib/images'
import { importInputSchema, toDraft, type RecipeDraft } from '@/lib/recipes/ai-draft'
import type { ProductInput } from '@/lib/schemas/product'
import type { ProfileInput } from '@/lib/schemas/profile'
import type { RecipeInput } from '@/lib/schemas/recipe'
import { putObject } from '@/lib/storage'

/**
 * Every studio mutation. Each action re-checks the session (never trusts the page that called it),
 * delegates to the DAL and refreshes the creator's public pages.
 */

const IMAGE_KINDS = new Set(['recipe', 'product', 'avatar', 'cover'])

/** After the response: delete this creator's uploads that were never saved (D20). */
function sweepLater(creator: { id: string }) {
  after(() =>
    sweepUploads(creator).catch((error) =>
      console.warn('[storage] sweep failed', error instanceof Error ? error.name : 'unknown'),
    ),
  )
}

export async function uploadImage(formData: FormData): Promise<ActionResult<string>> {
  const { creator } = await requireCreator('/studio')
  const kind = String(formData.get('kind'))
  const file = formData.get('file')
  if (!IMAGE_KINDS.has(kind) || !(file instanceof File)) return { ok: false, error: 'imageType' }
  if (!(await rateLimit(`upload:${creator.id}`, 60, 60 * 60))) return { ok: false, error: 'rateLimited' }

  const image = await toWebp(Buffer.from(await file.arrayBuffer()))
  if (!image.ok) return image
  const path = `${creator.id}/${kind}/${randomUUID()}.webp`
  await recordUpload(creator, path)
  try {
    await putObject(path, image.data, 'image/webp')
  } catch (error) {
    // Name and code only (e.g. AccessDenied): enough to fix the bucket setup, nothing sensitive.
    const code = error instanceof Error ? `${error.name} ${(error as { Code?: string }).Code ?? ''}` : 'unknown'
    console.error('[storage] upload failed', code.trim())
    return { ok: false, error: 'uploadFailed' }
  }
  sweepLater(creator)
  return { ok: true, data: path }
}

// ── Recipes ──

export async function createRecipeAction(): Promise<void> {
  const { creator } = await requireCreator('/studio/recipes')
  const id = await createRecipe(creator)
  redirect(`/studio/recipes/${id}`)
}

export async function saveRecipeAction(id: string, input: RecipeInput): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/recipes')
  const result = await saveRecipe(creator, id, input)
  if (!result.ok) return { ok: false, error: result.error, details: 'problems' in result ? result.problems : undefined }
  updateTag(tags.creator(creator.id))
  sweepLater(creator)
  return { ok: true }
}

/**
 * AI import (DECISIONS D30): a pasted caption becomes a draft the editor fills in and the creator
 * reviews. Nothing is saved to the recipe here; the editor's autosave does that.
 */
export async function importRecipeAction(input: {
  caption: string
  reelUrl: string
}): Promise<ActionResult<RecipeDraft>> {
  const { creator } = await requireCreator('/studio/recipes')
  if (!aiImportAvailable()) return { ok: false, error: 'importUnavailable' }
  const parsed = importInputSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'invalid' }
  if (!(await rateLimit(`ai-import:${creator.id}`, 50, 24 * 60 * 60))) return { ok: false, error: 'importLimit' }

  const logId = await startImport(creator, parsed.data.caption, parsed.data.reelUrl || null)
  let draft: RecipeDraft | null = null
  try {
    const answer = await draftRecipe(parsed.data.caption)
    if (answer) draft = toDraft(answer)
  } catch (error) {
    Sentry.captureException(error)
  }
  // An answer without ingredients or steps isn't a recipe: treat it like a failure.
  if (draft && draft.ingredients.length === 0 && draft.steps.length === 0) draft = null
  await finishImport(logId, draft)
  return draft ? { ok: true, data: draft } : { ok: false, error: 'importFailed' }
}

export async function deleteRecipeAction(id: string): Promise<void> {
  const { creator } = await requireCreator('/studio/recipes')
  await deleteRecipe(creator, id)
  updateTag(tags.creator(creator.id))
  redirect('/studio/recipes')
}

// ── Products ──

export async function saveProductAction(id: string | null, input: ProductInput): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/products')
  const result = await saveProduct(creator, id, input)
  if (!result.ok) return result
  updateTag(tags.creator(creator.id))
  sweepLater(creator)
  if (!id) redirect(`/studio/products/${result.id}`)
  return { ok: true }
}

export async function setProductStatusAction(
  id: string,
  status: 'draft' | 'published' | 'archived',
): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/products')
  const result = await setProductStatus(creator, id, status)
  if (!result.ok) return result
  updateTag(tags.creator(creator.id))
  return { ok: true }
}

export async function deleteProductAction(id: string): Promise<void> {
  const { creator } = await requireCreator('/studio/products')
  await deleteDraftProduct(creator, id)
  redirect('/studio/products')
}

// ── Profile ──

export async function saveProfileAction(input: ProfileInput): Promise<ActionResult> {
  const { creator } = await requireCreator('/studio/profile')
  const result = await saveProfile(creator, input)
  if (!result.ok) return result
  updateTag(tags.creator(creator.id))
  sweepLater(creator)
  updateTag(tags.handle(creator.handle))
  updateTag(tags.handle(result.handle))
  return { ok: true }
}

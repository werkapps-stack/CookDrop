import { desc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aiImports } from '@/db/schema'
import { db } from '@/lib/db'
import type { AiRecipe } from '@/lib/recipes/ai-draft'
import { makeCreator } from '../helpers/factories'

const ai = vi.hoisted(() => ({ aiImportAvailable: vi.fn(), draftRecipe: vi.fn() }))
vi.mock('@/lib/ai/recipe-import', () => ai)
const session = vi.hoisted(() => ({ creator: null as { id: string } | null }))
vi.mock('@/lib/dal/creators', () => ({ requireCreator: async () => ({ creator: session.creator }) }))
const { importRecipeAction } = await import('@/app/[locale]/studio/actions')

const answer: AiRecipe = {
  title: 'Garlic noodles',
  description: '',
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 10,
  ingredients: [
    { group: null, amount: 200, unit: 'g', item: 'noodles', note: '', needs_review: false },
    { group: null, amount: null, unit: '', item: 'butter', note: '', needs_review: true },
  ],
  steps: [{ text: 'Boil the noodles for 8 minutes.', timer_seconds: 480 }],
  tags: ['noodles'],
  diets: ['vegetarian'],
}
const input = {
  caption: 'Garlic noodles! 200g noodles, butter, garlic. Boil 8 min.',
  reelUrl: 'https://instagram.com/reel/x',
}
const lastLog = async (creatorId: string) =>
  (await db.select().from(aiImports).where(eq(aiImports.creatorId, creatorId)).orderBy(desc(aiImports.createdAt)))[0]

beforeEach(async () => {
  session.creator = await makeCreator()
  ai.aiImportAvailable.mockReturnValue(true)
  ai.draftRecipe.mockReset()
  ai.draftRecipe.mockResolvedValue(answer)
})

describe('AI recipe import', () => {
  it('returns a cleaned draft with the rows to check, and logs it as done', async () => {
    const result = await importRecipeAction(input)
    expect(result).toMatchObject({ ok: true, data: { title: 'Garlic noodles', review: ['butter'] } })
    expect(ai.draftRecipe).toHaveBeenCalledWith(input.caption)
    expect(await lastLog(session.creator!.id)).toMatchObject({
      status: 'done',
      sourceText: input.caption,
      sourceUrl: input.reelUrl,
      result: expect.objectContaining({ title: 'Garlic noodles' }),
    })
  })

  it('logs a failure when the API throws, refuses or finds no recipe', async () => {
    ai.draftRecipe.mockRejectedValueOnce(new Error('overloaded'))
    expect(await importRecipeAction(input)).toEqual({ ok: false, error: 'importFailed' })
    expect((await lastLog(session.creator!.id))?.status).toBe('failed')

    ai.draftRecipe.mockResolvedValueOnce(null)
    expect(await importRecipeAction(input)).toEqual({ ok: false, error: 'importFailed' })

    ai.draftRecipe.mockResolvedValueOnce({ ...answer, ingredients: [], steps: [] })
    expect(await importRecipeAction(input)).toEqual({ ok: false, error: 'importFailed' })
    expect((await lastLog(session.creator!.id))?.result).toBeNull()
  })

  it('checks the input and the key before calling anything', async () => {
    expect(await importRecipeAction({ caption: '   ', reelUrl: '' })).toEqual({ ok: false, error: 'captionEmpty' })
    expect(await importRecipeAction({ caption: 'x'.repeat(10_001), reelUrl: '' })).toEqual({
      ok: false,
      error: 'captionTooLong',
    })
    // A bad reel URL is dropped, not an error: it's only stored.
    expect(await importRecipeAction({ caption: 'soup', reelUrl: 'javascript:alert(1)' })).toMatchObject({ ok: true })
    expect((await lastLog(session.creator!.id))?.sourceUrl).toBeNull()

    ai.aiImportAvailable.mockReturnValue(false)
    expect(await importRecipeAction(input)).toEqual({ ok: false, error: 'importUnavailable' })
    expect(ai.draftRecipe).toHaveBeenCalledTimes(1)
  })

  it('allows 50 imports per creator per day, counted per creator', async () => {
    for (let i = 0; i < 50; i++) expect((await importRecipeAction(input)).ok).toBe(true)
    expect(await importRecipeAction(input)).toEqual({ ok: false, error: 'importLimit' })
    expect(ai.draftRecipe).toHaveBeenCalledTimes(50)

    session.creator = await makeCreator()
    expect((await importRecipeAction(input)).ok).toBe(true)
  })
})

import { and, eq } from 'drizzle-orm'
import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { entitlements, pdfExports, recipes, user } from '@/db/schema'
import { db } from '@/lib/db'
import { rateLimit } from '@/lib/dal/rate-limit'
import type { Viewer } from '@/lib/dal/viewer'
import { getObject, putObject } from '@/lib/storage'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const pending = vi.hoisted(() => [] as Array<() => unknown>)
vi.mock('next/server', () => ({ after: (fn: () => unknown) => pending.push(fn) }))
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'en',
  getTranslations: async () => (key: string, values?: Record<string, unknown>) =>
    [key, ...Object.values(values ?? {})].join(' '),
}))
const { getCookbookPdf, PDF_BUILDS_PER_HOUR } = await import('@/lib/pdf/export')

const runAfter = async () => {
  for (const fn of pending.splice(0)) await fn()
}
const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 10)

async function buyer(productId?: string): Promise<Viewer> {
  const email = `b-${uid()}@test.cookdrop.app`
  const [u] = await db.insert(user).values({ email }).returning({ id: user.id })
  if (productId) await db.insert(entitlements).values({ buyerId: u!.id, productId })
  return { id: u!.id, email, role: 'buyer' }
}

async function cookbook(recipeCount = 2, photoPath: string | null = null) {
  const creator = await makeCreator()
  const items = []
  for (let i = 0; i < recipeCount; i++) items.push(await makeRecipe(creator.id, { photoPath }))
  const product = await makeProduct(
    creator.id,
    items.map((r) => ({ recipeId: r.id })),
  )
  return { creator, product, recipes: items }
}

const stored = (userId: string, productId: string) =>
  db
    .select()
    .from(pdfExports)
    .where(and(eq(pdfExports.userId, userId), eq(pdfExports.productId, productId)))
    .then((rows) => rows[0] ?? null)

const bytes = async (body: ReadableStream | Uint8Array<ArrayBuffer>) =>
  Buffer.from(await new Response(body).arrayBuffer())

describe('cookbook PDF (D32)', () => {
  it('only buyers with open access and the creator get it', async () => {
    const { creator, product } = await cookbook()
    const me = await buyer(product.id)
    const stranger = await buyer()

    const mine = await getCookbookPdf(me, product.id)
    expect(mine.ok).toBe(true)
    if (mine.ok) expect((await bytes(mine.body)).subarray(0, 5).toString()).toBe('%PDF-')
    expect(await getCookbookPdf(stranger, product.id)).toEqual({ ok: false, error: 'notFound' })
    expect((await getCookbookPdf(creator.viewer, product.id)).ok).toBe(true)

    // Refunded: access is revoked, so the PDF goes too.
    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, me.id))
    expect(await getCookbookPdf(me, product.id)).toEqual({ ok: false, error: 'notFound' })
    await runAfter()
  })

  it('builds once, then serves the stored file until something printed changes', async () => {
    const {
      product,
      recipes: [first],
    } = await cookbook()
    const me = await buyer(product.id)

    const built = await getCookbookPdf(me, product.id)
    expect(built.ok && built.body instanceof Uint8Array).toBe(true)
    const row = await stored(me.id, product.id)
    expect(row).not.toBeNull()
    expect(await getObject(row!.path)).not.toBeNull()

    const again = await getCookbookPdf(me, product.id)
    expect(again.ok && again.body instanceof ReadableStream).toBe(true) // from storage
    expect((await stored(me.id, product.id))!.path).toBe(row!.path)

    // A recipe edit makes a new file and deletes the old one.
    await db.update(recipes).set({ title: 'Renamed', updatedAt: new Date() }).where(eq(recipes.id, first!.id))
    const rebuilt = await getCookbookPdf(me, product.id)
    expect(rebuilt.ok && rebuilt.body instanceof Uint8Array).toBe(true)
    const next = await stored(me.id, product.id)
    expect(next!.path).not.toBe(row!.path)
    expect(await getObject(row!.path)).toBeNull()

    // So does a new email (it's printed in the footer).
    const renamed = await getCookbookPdf({ ...me, email: `new-${me.email}` }, product.id)
    expect(renamed.ok && renamed.body instanceof Uint8Array).toBe(true)
    await runAfter()
  })

  it('the sweep deletes files whose access ended or whose user is gone', async () => {
    const { product } = await cookbook()
    const leaving = await buyer(product.id)
    const refunded = await buyer(product.id)
    const staying = await buyer(product.id)
    for (const v of [leaving, refunded, staying]) await getCookbookPdf(v, product.id)
    const [a, b, c] = await Promise.all([leaving, refunded, staying].map((v) => stored(v.id, product.id)))

    await db.delete(user).where(eq(user.id, leaving.id))
    await db.update(entitlements).set({ status: 'revoked' }).where(eq(entitlements.buyerId, refunded.id))
    await runAfter()
    const { sweepPdfExports } = await import('@/lib/dal/pdf')
    await sweepPdfExports()

    expect(await getObject(a!.path)).toBeNull()
    expect(await getObject(b!.path)).toBeNull()
    expect(await getObject(c!.path)).not.toBeNull()
    expect(await stored(staying.id, product.id)).not.toBeNull()
    expect(await stored(refunded.id, product.id)).toBeNull()
  })

  it(`builds at most ${PDF_BUILDS_PER_HOUR} new files per user an hour; stored files still download`, async () => {
    const { product } = await cookbook()
    const me = await buyer(product.id)
    await getCookbookPdf(me, product.id)
    for (let i = 1; i < PDF_BUILDS_PER_HOUR; i++) await rateLimit(`pdf:${me.id}`, PDF_BUILDS_PER_HOUR, 3600)

    expect((await getCookbookPdf(me, product.id)).ok).toBe(true) // stored
    expect(await getCookbookPdf({ ...me, email: `x-${me.email}` }, product.id)).toEqual({ ok: false, error: 'limit' })
    await runAfter()
  })

  describe('a 35-recipe cookbook with photos (spec acceptance)', () => {
    let photo: string
    beforeAll(async () => {
      photo = `test/${uid()}/photo.webp`
      const image = await sharp({
        create: { width: 1600, height: 1000, channels: 3, background: { r: 200, g: 90, b: 40 } },
      })
        .webp()
        .toBuffer()
      await putObject(photo, image, 'image/webp')
    })

    it('generates in under 20 seconds, with a page per recipe, and is cached', async () => {
      const ingredients = Array.from({ length: 10 }, (_, i) => ({
        group: i < 5 ? 'Sauce' : null,
        amount: i % 3 === 0 ? null : i + 0.5,
        unit: i % 2 ? 'g' : 'cup',
        item: `ingredient number ${i}`,
        note: i % 4 ? '' : 'finely chopped',
      }))
      const steps = Array.from({ length: 8 }, (_, i) => ({
        text: `Step ${i}: stir gently and keep going until it smells wonderful and looks glossy. `.repeat(2),
        timer_seconds: i % 3 ? null : 600,
      }))
      const creator = await makeCreator()
      const items = []
      for (let i = 0; i < 35; i++) items.push(await makeRecipe(creator.id, { photoPath: photo, ingredients, steps }))
      const product = await makeProduct(
        creator.id,
        items.map((r) => ({ recipeId: r.id })),
        { coverPath: photo },
      )
      const me = await buyer(product.id)

      const started = performance.now()
      const result = await getCookbookPdf(me, product.id)
      const seconds = (performance.now() - started) / 1000
      expect(result.ok).toBe(true)
      expect(seconds).toBeLessThan(20)
      if (!result.ok) return
      const pdf = await bytes(result.body)
      // Cover, contents, 35 recipes (some run over), creator links.
      expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)!.length).toBeGreaterThanOrEqual(38)

      const cached = await getCookbookPdf(me, product.id)
      expect(cached.ok && cached.body instanceof ReadableStream).toBe(true)
      await runAfter()
    }, 60_000)
  })
})

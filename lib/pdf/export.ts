import 'server-only'
import { randomUUID } from 'node:crypto'
import { after } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { getPdfExport, getPdfSource, savePdfExport, sweepPdfExports, type PdfSource } from '@/lib/dal/pdf'
import { rateLimit } from '@/lib/dal/rate-limit'
import type { Viewer } from '@/lib/dal/viewer'
import { formatClock, formatDuration, totalMinutes } from '@/lib/format'
import { storedImageAsJpeg } from '@/lib/images'
import { storefrontUrl } from '@/lib/links'
import { getObject, putObject } from '@/lib/storage'
import { renderCookbook, type PdfCookbook } from './document'
import { pdfFileName, pdfVersion } from './version'

/**
 * A buyer's cookbook PDF (DECISIONS D32): served from storage while nothing printed has changed,
 * built again otherwise. The footer names the buyer, so each buyer gets their own file.
 */

/** New files per user per hour. Downloading a stored file doesn't count. */
export const PDF_BUILDS_PER_HOUR = 10
const PHOTO_WIDTH = 1000
const PHOTOS_AT_ONCE = 4

export type PdfResult =
  | { ok: true; body: ReadableStream | Uint8Array<ArrayBuffer>; fileName: string }
  | { ok: false; error: 'notFound' | 'limit' }

/** Builds in progress in this process, so a double tap builds once. */
const building = new Map<string, Promise<Buffer>>()

export async function getCookbookPdf(viewer: Viewer, productId: string): Promise<PdfResult> {
  const source = await getPdfSource(viewer.id, productId)
  if (!source) return { ok: false, error: 'notFound' }
  const locale = await getLocale()
  const version = pdfVersion({
    productUpdatedAt: source.updatedAt,
    creatorName: source.creatorName,
    handle: source.handle,
    socials: source.socials,
    recipes: source.recipes,
    email: viewer.email,
    locale,
  })
  const fileName = pdfFileName(source.slug)

  const stored = await getPdfExport(viewer.id, productId)
  if (stored?.version === version) {
    const file = await getObject(stored.path)
    if (file) return { ok: true, body: file.body, fileName }
  }

  const key = `${viewer.id}:${productId}:${version}`
  let job = building.get(key)
  if (!job) {
    if (!(await rateLimit(`pdf:${viewer.id}`, PDF_BUILDS_PER_HOUR, 3600))) return { ok: false, error: 'limit' }
    job = build(source, viewer, version).finally(() => building.delete(key))
    building.set(key, job)
  }
  return { ok: true, body: new Uint8Array(await job), fileName }
}

async function build(source: PdfSource, viewer: Viewer, version: string): Promise<Buffer> {
  const [book, cover, photos] = await Promise.all([
    labels(source, viewer.email),
    storedImageAsJpeg(source.coverPath, PHOTO_WIDTH),
    mapLimit(source.recipes, PHOTOS_AT_ONCE, (r) => storedImageAsJpeg(r.photoPath, PHOTO_WIDTH)),
  ])
  const pdf = await renderCookbook({
    ...book,
    cover,
    recipes: source.recipes.map((r, i) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      photo: photos[i],
      servings: r.servings,
      minutes: totalMinutes(r.prepMinutes, r.cookMinutes),
      ingredients: r.ingredients,
      steps: r.steps,
    })),
  })
  // A new name per build: a download of the old file that's still running isn't cut off.
  const path = `pdf/${source.id}/${viewer.id}-${randomUUID()}.pdf`
  await putObject(path, pdf, 'application/pdf')
  await savePdfExport(viewer.id, source.id, path, version)
  after(() => sweepPdfExports())
  return pdf
}

async function labels(source: PdfSource, email: string): Promise<Omit<PdfCookbook, 'cover' | 'recipes'>> {
  const [t, units, profile] = await Promise.all([
    getTranslations('pdf'),
    getTranslations('units'),
    getTranslations('profile'),
  ])
  return {
    locale: await getLocale(),
    title: source.title,
    creatorName: source.creatorName,
    storefrontUrl: storefrontUrl(source.handle),
    socials: source.socials,
    labels: {
      by: t('by', { name: source.creatorName }),
      recipeCount: t('recipeCount', { count: source.recipes.length }),
      contents: t('contents'),
      ingredients: t('ingredients'),
      method: t('method'),
      licensedTo: t('licensedTo', { email }),
      moreFrom: t('moreFrom', { name: source.creatorName }),
      serves: (n) => t('serves', { count: n }),
      duration: (minutes) => formatDuration(minutes, units),
      timer: (seconds) => formatClock(seconds),
      page: (n, total) => t('page', { n, total }),
      social: (key) => (['instagram', 'tiktok', 'youtube', 'website'].includes(key) ? profile(key) : key),
    },
  }
}

/** Like Promise.all over `items`, with at most `limit` running at once. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

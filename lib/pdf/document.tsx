import 'server-only'
import { join } from 'node:path'
import { Document, Font, Image, Link, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { groupIngredients, isBlankIngredient } from '@/lib/recipes/group'
import { displayQuantity } from '@/lib/recipes/scale'
import type { Ingredient, Step } from '@/lib/schemas/recipe'

/**
 * The cookbook PDF layout (spec: PDF export; DECISIONS D32). Takes everything it prints, photos
 * already converted to JPEG, and returns the file. No database, storage or request access here.
 */

const fonts = join(process.cwd(), 'assets/fonts')
Font.register({
  family: 'Inter',
  fonts: [
    { src: join(fonts, 'Inter-Regular.ttf'), fontWeight: 400 },
    { src: join(fonts, 'Inter-SemiBold.ttf'), fontWeight: 600 },
  ],
})
Font.register({ family: 'Fraunces', src: join(fonts, 'Fraunces-SemiBold.ttf'), fontWeight: 600 })
// Words stay whole: the default hyphenation splits English words mid-syllable.
Font.registerHyphenationCallback((word) => [word])

export type PdfRecipe = {
  id: string
  title: string
  description: string | null
  photo: Buffer | null
  servings: number
  minutes: number | null
  ingredients: Ingredient[]
  steps: Step[]
}

export type PdfLabels = {
  by: string
  recipeCount: string
  contents: string
  ingredients: string
  method: string
  licensedTo: string
  moreFrom: string
  serves: (n: number) => string
  duration: (minutes: number) => string
  timer: (seconds: number) => string
  page: (n: number, total: number) => string
  social: (key: string) => string
}

export type PdfCookbook = {
  locale: string
  title: string
  creatorName: string
  storefrontUrl: string
  socials: Record<string, string | undefined>
  cover: Buffer | null
  recipes: PdfRecipe[]
  labels: PdfLabels
}

const INK = '#1F1A17'
const MUTED = '#6B625C'
const ACCENT = '#C9461F'
const LINE = '#E8E1DA'

const s = StyleSheet.create({
  page: { fontFamily: 'Inter', fontSize: 10.5, color: INK, padding: 48, paddingBottom: 64 },
  // Not on the page: react-pdf drops the fixed footer (page numbers) when the page sets a line height.
  body: { lineHeight: 1.45 },
  heading: { fontFamily: 'Fraunces', fontWeight: 600, lineHeight: 1.15 },
  muted: { color: MUTED },
  coverPhoto: { width: '100%', height: 360, objectFit: 'cover', borderRadius: 8, marginBottom: 32 },
  photo: { width: '100%', height: 220, objectFit: 'cover', borderRadius: 6, marginBottom: 18 },
  section: { fontSize: 9, fontWeight: 600, letterSpacing: 1.2, color: ACCENT, marginTop: 16, marginBottom: 6 },
  group: { fontWeight: 600, marginTop: 6, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 3 },
  amount: { width: 72, fontWeight: 600 },
  stepNumber: { width: 18, fontWeight: 600, color: ACCENT },
  tocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: LINE,
  },
  footer: {
    position: 'absolute',
    left: 48,
    right: 48,
    bottom: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#A39A93',
  },
})

const safeUrl = (url: string | undefined) => (url && /^https:\/\/[^\s]+$/.test(url) ? url : null)

function Footer({ labels }: { labels: PdfLabels }) {
  return (
    <View style={s.footer} fixed>
      <Text>{labels.licensedTo}</Text>
      <Text render={({ pageNumber, totalPages }) => labels.page(pageNumber, totalPages)} />
    </View>
  )
}

/** One A4 page (more if the content runs over), with the footer on each. */
function Sheet({ labels, children }: { labels: PdfLabels; children: React.ReactNode }) {
  return (
    <Page size="A4" style={s.page}>
      <View style={s.body}>{children}</View>
      <Footer labels={labels} />
    </Page>
  )
}

function Ingredients({ recipe, locale }: { recipe: PdfRecipe; locale: string }) {
  const groups = groupIngredients(recipe.ingredients.filter((i) => !isBlankIngredient(i)))
  return groups.map((g, gi) => (
    <View key={gi}>
      {g.group && <Text style={s.group}>{g.group}</Text>}
      {g.items.map(({ ingredient: i, index }) => {
        // As written: the PDF is the recipe at its own servings, in the creator's units.
        const q = displayQuantity(i, recipe.servings, recipe.servings, null, locale)
        return (
          <View key={index} style={s.row} wrap={false}>
            <Text style={s.amount}>{[q.amount, q.unit].filter(Boolean).join(' ')}</Text>
            <Text style={{ flex: 1 }}>{i.note ? `${i.item}, ${i.note}` : i.item}</Text>
          </View>
        )
      })}
    </View>
  ))
}

function RecipePage({
  recipe,
  labels,
  locale,
  onPage,
}: {
  recipe: PdfRecipe
  labels: PdfLabels
  locale: string
  onPage: OnPage
}) {
  const meta = [labels.serves(recipe.servings), recipe.minutes ? labels.duration(recipe.minutes) : null]
  const steps = recipe.steps.filter((step) => step.text)
  return (
    <Sheet labels={labels}>
      <View render={({ pageNumber }) => (onPage(recipe.id, pageNumber), null)} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- a react-pdf Image, not an HTML img; PDFs have no alt text */}
      {recipe.photo && <Image src={{ data: recipe.photo, format: 'jpg' }} style={s.photo} />}
      <Text style={[s.heading, { fontSize: 24 }]}>{recipe.title}</Text>
      <Text style={[s.muted, { marginTop: 4 }]}>{meta.filter(Boolean).join(' · ')}</Text>
      {recipe.description && <Text style={{ marginTop: 10 }}>{recipe.description}</Text>}
      <Text style={s.section}>{labels.ingredients.toUpperCase()}</Text>
      <Ingredients recipe={recipe} locale={locale} />
      <Text style={s.section}>{labels.method.toUpperCase()}</Text>
      {steps.map((step, n) => (
        <View key={n} style={[s.row, { marginBottom: 7 }]} wrap={false}>
          <Text style={s.stepNumber}>{n + 1}</Text>
          <Text style={{ flex: 1 }}>
            {step.text}
            {step.timer_seconds ? <Text style={s.muted}> ({labels.timer(step.timer_seconds)})</Text> : null}
          </Text>
        </View>
      ))}
    </Sheet>
  )
}

type OnPage = (recipeId: string, pageNumber: number) => void

function Cookbook({ book, pages, onPage }: { book: PdfCookbook; pages: Map<string, number>; onPage: OnPage }) {
  const { labels } = book
  const links = Object.entries(book.socials).flatMap(([key, url]) => {
    const safe = safeUrl(url)
    return safe ? [{ key, url: safe }] : []
  })
  return (
    <Document
      language={book.locale}
      title={book.title}
      author={book.creatorName}
      creator="Cookdrop"
      producer="Cookdrop"
    >
      <Sheet labels={labels}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- a react-pdf Image, not an HTML img; PDFs have no alt text */}
        {book.cover && <Image src={{ data: book.cover, format: 'jpg' }} style={s.coverPhoto} />}
        <Text style={[s.heading, { fontSize: 34 }]}>{book.title}</Text>
        <Text style={[s.muted, { fontSize: 13, marginTop: 8 }]}>{labels.by}</Text>
        <Text style={[s.muted, { marginTop: 4 }]}>{labels.recipeCount}</Text>
      </Sheet>
      <Sheet labels={labels}>
        <Text style={[s.heading, { fontSize: 24, marginBottom: 12 }]}>{labels.contents}</Text>
        {book.recipes.map((r) => (
          <View key={r.id} style={s.tocRow} wrap={false}>
            <Text style={{ flex: 1, paddingRight: 12 }}>{r.title}</Text>
            <Text style={s.muted}>{pages.get(r.id) ?? ''}</Text>
          </View>
        ))}
      </Sheet>
      {book.recipes.map((r) => (
        <RecipePage key={r.id} recipe={r} labels={labels} locale={book.locale} onPage={onPage} />
      ))}
      <Sheet labels={labels}>
        <Text style={[s.heading, { fontSize: 24, marginBottom: 12 }]}>{labels.moreFrom}</Text>
        <Link src={book.storefrontUrl} style={{ color: ACCENT, fontSize: 13 }}>
          {book.storefrontUrl.replace(/^https?:\/\//, '')}
        </Link>
        {links.map((l) => (
          <View key={l.key} style={[s.row, { marginTop: 8 }]}>
            <Text style={[s.amount, { fontWeight: 400 }, s.muted]}>{labels.social(l.key)}</Text>
            <Link src={l.url} style={{ color: INK, flex: 1 }}>
              {l.url.replace(/^https:\/\//, '')}
            </Link>
          </View>
        ))}
      </Sheet>
    </Document>
  )
}

/**
 * Renders twice: the first pass only learns which page each recipe starts on, so the contents can
 * show page numbers (the contents never change length, so the numbers stay right).
 */
export async function renderCookbook(book: PdfCookbook): Promise<Buffer> {
  const pages = new Map<string, number>()
  const record: OnPage = (id, n) => {
    if (!pages.has(id)) pages.set(id, n)
  }
  await renderToBuffer(<Cookbook book={book} pages={new Map()} onPage={record} />)
  return renderToBuffer(<Cookbook book={book} pages={pages} onPage={() => {}} />)
}

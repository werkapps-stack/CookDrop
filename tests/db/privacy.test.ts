import { describe, expect, it } from 'vitest'
import { favorites, orders, recipeOpens, shoppingListItems, user } from '@/db/schema'
import { exportUserData } from '@/lib/dal/account'
import { closeReport, countOpenReports, listReports } from '@/lib/dal/admin'
import { createReport } from '@/lib/dal/reports'
import type { Viewer } from '@/lib/dal/viewer'
import { db } from '@/lib/db'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 14)
const admin: Viewer = { id: crypto.randomUUID(), email: 'admin@test.cookdrop.app', role: 'admin' }
const buyerViewer: Viewer = { ...admin, role: 'buyer' }

const notice = (path: string) => ({
  path,
  reason: 'copyright' as const,
  details: 'These photos are mine, first posted on my blog.',
  name: 'Jo Example',
  email: `jo-${uid()}@example.com`,
  goodFaith: 'on' as const,
})

describe('content reports (D27)', () => {
  it('stores a notice, lists it open, and closes it once', async () => {
    const before = await countOpenReports(admin)
    await createReport(notice('/@marie/first'))
    expect(await countOpenReports(admin)).toBe(before + 1)

    const report = (await listReports(admin)).find((r) => r.path === '/@marie/first')!
    expect(report).toMatchObject({ status: 'open', reason: 'copyright', reporterName: 'Jo Example', closedAt: null })

    await closeReport(admin, report.id, 'dismissed')
    await closeReport(admin, report.id, 'resolved') // already closed: stays dismissed
    const closed = (await listReports(admin)).find((r) => r.id === report.id)!
    expect(closed.status).toBe('dismissed')
    expect(closed.closedAt).toBeInstanceOf(Date)
    expect(await countOpenReports(admin)).toBe(before)
  })

  it('lists open reports before closed ones', async () => {
    await createReport(notice('/@marie/closed'))
    const toClose = (await listReports(admin)).find((r) => r.path === '/@marie/closed')!
    await closeReport(admin, toClose.id, 'resolved')
    await createReport(notice('/@marie/open'))
    const statuses = (await listReports(admin)).map((r) => r.status)
    expect(statuses.lastIndexOf('open')).toBeLessThan(statuses.findIndex((s) => s !== 'open'))
  })

  it('only admins read or close reports', async () => {
    await expect(listReports(buyerViewer)).rejects.toThrow('Admins only')
    await expect(countOpenReports(buyerViewer)).rejects.toThrow('Admins only')
    await expect(closeReport(buyerViewer, crypto.randomUUID(), 'resolved')).rejects.toThrow('Admins only')
  })
})

describe('data export (D27)', () => {
  async function shop() {
    const creator = await makeCreator()
    const recipe = await makeRecipe(creator.id, { title: 'Leek soup' })
    const product = await makeProduct(creator.id, [{ recipeId: recipe.id }], { title: 'Winter Pot' })
    const email = `b-${uid()}@test.cookdrop.app`
    const [buyer] = await db.insert(user).values({ email }).returning({ id: user.id })
    await db.insert(orders).values({
      buyerId: buyer!.id,
      productId: product.id,
      creatorId: creator.id,
      stripeCheckoutSessionId: `cs_test_${uid()}`,
      amountSubtotal: 1900,
      amountTotal: 1900,
      amountTax: 303,
      currency: 'eur',
      buyerCountry: 'DE',
      status: 'paid',
      paidAt: new Date(),
    })
    await db.insert(favorites).values({ buyerId: buyer!.id, recipeId: recipe.id })
    await db.insert(recipeOpens).values({ buyerId: buyer!.id, recipeId: recipe.id })
    await db.insert(shoppingListItems).values({ buyerId: buyer!.id, item: 'leeks', amount: 2 })
    return { creator, buyerId: buyer!.id, email }
  }

  it("gives a buyer their account, purchases and cooking data, and nobody else's", async () => {
    const { buyerId, email } = await shop()
    await shop() // another buyer
    const data = (await exportUserData(buyerId))!
    expect(data.account.email).toBe(email)
    expect(data.purchases).toEqual([
      expect.objectContaining({ product: 'Winter Pot', amountTotal: 1900, country: 'DE' }),
    ])
    expect(data.favourites).toEqual([expect.objectContaining({ recipe: 'Leek soup' })])
    expect(data.recipeOpens).toHaveLength(1)
    expect(data.shoppingList).toEqual([expect.objectContaining({ item: 'leeks', amount: 2 })])
    expect(data).not.toHaveProperty('creator')
  })

  it('gives a creator their storefront, recipes, products and sales without buyer details', async () => {
    const { creator, email } = await shop()
    const data = (await exportUserData(creator.viewer.id))!
    expect(data.creator).toMatchObject({ handle: creator.handle })
    expect(data.recipes?.map((r) => r.title)).toEqual(['Leek soup'])
    expect(data.products?.map((p) => p.title)).toEqual(['Winter Pot'])
    expect(data.sales).toHaveLength(1)
    const text = JSON.stringify(data.sales)
    expect(text).not.toContain(email)
    expect(text).not.toContain('"DE"')
  })

  it('returns null for an unknown user', async () => {
    expect(await exportUserData(crypto.randomUUID())).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { getPayoutState, saveStripeAccount, setPayoutStatus } from '@/lib/dal/payouts'
import { setProductStatus } from '@/lib/dal/products'
import { makeCreator, makeProduct, makeRecipe } from '../helpers/factories'

const acct = () => `acct_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`

describe('payouts', () => {
  it('publishing needs payouts ready', async () => {
    for (const payoutStatus of ['none', 'action_required', 'in_review', 'rejected'] as const) {
      const me = await makeCreator({ payoutStatus })
      const p = await makeProduct(me.id, [{ recipeId: (await makeRecipe(me.id)).id }], { status: 'draft' })
      expect(await setProductStatus(me, p.id, 'published')).toEqual({ ok: false, error: 'payoutsNotReady' })
    }
    const ready = await makeCreator({ payoutStatus: 'ready' })
    const p = await makeProduct(ready.id, [{ recipeId: (await makeRecipe(ready.id)).id }], { status: 'draft' })
    expect(await setProductStatus(ready, p.id, 'published')).toEqual({ ok: true })
  })

  it('unpublishing and archiving work whatever the payout status', async () => {
    const me = await makeCreator({ payoutStatus: 'action_required' })
    const p = await makeProduct(me.id, [{ recipeId: (await makeRecipe(me.id)).id }])
    expect(await setProductStatus(me, p.id, 'draft')).toEqual({ ok: true })
    expect(await setProductStatus(me, p.id, 'archived')).toEqual({ ok: true })
  })

  it('saves the Stripe account once and keeps the first one', async () => {
    const me = await makeCreator({ payoutStatus: 'none' })
    const first = acct()
    expect(await saveStripeAccount(me, first, 'DE')).toBe(first)
    expect(await saveStripeAccount(me, acct(), 'FR')).toBe(first)
    expect(await getPayoutState(me)).toEqual({ accountId: first, status: 'action_required', country: 'DE' })
  })

  it('updates the status of the creator who owns the account only', async () => {
    const id = acct()
    const me = await makeCreator({ payoutStatus: 'action_required', stripeAccountId: id })
    const other = await makeCreator({ payoutStatus: 'action_required', stripeAccountId: acct() })
    expect(await setPayoutStatus(id, 'ready')).toBe(true)
    expect((await getPayoutState(me))?.status).toBe('ready')
    expect((await getPayoutState(other))?.status).toBe('action_required')
    expect(await setPayoutStatus(acct(), 'ready')).toBe(false)
  })
})

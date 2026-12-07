import Stripe from 'stripe'
import { describe, expect, it, vi } from 'vitest'
import { getPayoutState } from '@/lib/dal/payouts'
import { testEnv } from '../helpers/env'
import { makeCreator } from '../helpers/factories'

const fetchPayoutStatus = vi.hoisted(() => vi.fn())
vi.mock('@/lib/stripe/connect', () => ({ fetchPayoutStatus }))
const { POST } = await import('@/app/api/stripe/connect-webhook/route')

const signer = new Stripe('sk_test_unused')

function thinEvent(type: string, accountId: string) {
  return JSON.stringify({
    id: `evt_${crypto.randomUUID().replaceAll('-', '')}`,
    object: 'v2.core.event',
    type,
    created: new Date().toISOString(),
    livemode: false,
    related_object: { id: accountId, type: 'v2.core.account', url: `/v2/core/accounts/${accountId}` },
  })
}

function post(body: string, signature: string) {
  return POST(
    new Request('http://localhost/api/stripe/connect-webhook', {
      method: 'POST',
      body,
      headers: { 'stripe-signature': signature },
    }),
  )
}

const signed = (body: string) =>
  signer.webhooks.generateTestHeaderString({ payload: body, secret: testEnv.STRIPE_CONNECT_WEBHOOK_SECRET })

describe('connect webhook', () => {
  it('rejects a bad signature without touching anything', async () => {
    const body = thinEvent('v2.core.account[requirements].updated', 'acct_x')
    const res = await post(body, 't=1,v1=bad')
    expect(res.status).toBe(400)
    expect(fetchPayoutStatus).not.toHaveBeenCalled()
  })

  it('re-reads the account and stores its status, also when the event repeats', async () => {
    const accountId = `acct_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`
    const me = await makeCreator({ payoutStatus: 'action_required', stripeAccountId: accountId })
    fetchPayoutStatus.mockResolvedValue('ready')
    const body = thinEvent('v2.core.account[configuration.recipient].capability_status_updated', accountId)

    for (let i = 0; i < 2; i++) expect((await post(body, signed(body))).status).toBe(200)
    expect(fetchPayoutStatus).toHaveBeenCalledWith(accountId)
    expect((await getPayoutState(me))?.status).toBe('ready')
  })

  it('ignores unrelated events', async () => {
    fetchPayoutStatus.mockClear()
    const body = thinEvent('v1.billing.meter.error_report_triggered', 'mtr_123')
    expect((await post(body, signed(body))).status).toBe(200)
    expect(fetchPayoutStatus).not.toHaveBeenCalled()
  })

  it('asks Stripe to retry when the account lookup fails', async () => {
    fetchPayoutStatus.mockRejectedValueOnce(new Error('Stripe down'))
    const body = thinEvent('v2.core.account.updated', 'acct_retry')
    expect((await post(body, signed(body))).status).toBe(500)
  })
})

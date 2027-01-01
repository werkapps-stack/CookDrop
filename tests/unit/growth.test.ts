import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from '@/lib/csv'
import { dayIn, endOfDay } from '@/lib/dates'
import { codeParamSchema, discountCodeSchema } from '@/lib/schemas/discount'
import { calculateSplit, isChargeable, priceAfterDiscount } from '@/lib/stripe/split'

describe('priceAfterDiscount', () => {
  it.each([
    [1900, 20, 1520], // the sandbox charged 15.20 with 3.80 off (2027-01-01)
    [1900, 100, 0],
    [1900, 98, 38],
    [699, 15, 594], // 104.85 rounds to 105
    [999, 50, 499], // 499.5 rounds half up: discount 500
    [100, 1, 99],
  ])('%i cents with %i %% off → %i', (price, percent, expected) => {
    expect(priceAfterDiscount(price, percent)).toBe(expected)
  })

  it('charges 0 or at least €0.50', () => {
    expect(isChargeable(0)).toBe(true)
    expect(isChargeable(50)).toBe(true)
    expect(isChargeable(49)).toBe(false)
    expect(isChargeable(1)).toBe(false)
  })

  it('splits a fully discounted order into nothing', () => {
    expect(calculateSplit({ amountTotal: 0, amountTax: 0, feeBps: 1000, stripeFee: 0 }).creatorAmount).toBe(0)
  })
})

describe('discount code input', () => {
  const base = { code: 'marie20', percentOff: '20', productId: 'all', maxRedemptions: '', expiresOn: '' }

  it('stores codes in capitals, "all" as no product, empty optional fields as undefined', () => {
    expect(discountCodeSchema.parse(base)).toEqual({ code: 'MARIE20', percentOff: 20, productId: null })
  })

  it.each([
    [{ code: 'ab' }, 'codeFormat'],
    [{ code: 'MARIE 20' }, 'codeFormat'],
    [{ code: 'A'.repeat(21) }, 'codeFormat'],
    [{ percentOff: '0' }, 'codePercent'],
    [{ percentOff: '101' }, 'codePercent'],
    [{ percentOff: '12.5' }, 'codePercent'],
    [{ maxRedemptions: '0' }, 'codeMax'],
    [{ expiresOn: '2020-01-01' }, 'codeExpiry'],
    [{ expiresOn: '31.01.2030' }, 'codeExpiry'],
    [{ productId: 'not-a-uuid' }, 'notFound'],
  ])('refuses %j with %s', (change, message) => {
    const result = discountCodeSchema.safeParse({ ...base, ...change })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.message)).toContain(message)
  })

  it('keeps a limit and a last day', () => {
    const next = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
    const parsed = discountCodeSchema.parse({ ...base, maxRedemptions: '50', expiresOn: next })
    expect(parsed.maxRedemptions).toBe(50)
    expect(dayIn(parsed.expiresOn!, 'Europe/Berlin')).toBe(next)
  })

  it('reads ?code= loosely: anything odd is no code', () => {
    expect(codeParamSchema.parse(' marie20 ')).toBe('MARIE20')
    expect(codeParamSchema.parse(undefined)).toBeUndefined()
    expect(codeParamSchema.parse(['A', 'B'])).toBeUndefined()
    expect(codeParamSchema.parse('<script>')).toBeUndefined()
  })
})

describe('dates in Berlin', () => {
  it('ends a winter day at 22:59:59 UTC and a summer day at 21:59:59 UTC', () => {
    expect(endOfDay('2027-01-31', 'Europe/Berlin').toISOString()).toBe('2027-01-31T22:59:59.000Z')
    expect(endOfDay('2027-07-31', 'Europe/Berlin').toISOString()).toBe('2027-07-31T21:59:59.000Z')
  })

  it('names the Berlin day of an instant', () => {
    expect(dayIn(new Date('2027-01-31T23:30:00Z'), 'Europe/Berlin')).toBe('2027-02-01')
    expect(dayIn(new Date('2027-01-31T22:30:00Z'), 'Europe/Berlin')).toBe('2027-01-31')
  })
})

describe('CSV', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('Pasta, quick')).toBe('"Pasta, quick"')
    expect(csvCell('The "best" stew')).toBe('"The ""best"" stew"')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
  })

  it('keeps spreadsheets from running text as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+49 stew')).toBe("'+49 stew")
    expect(csvCell('-5')).toBe("'-5")
    expect(csvCell('@handle')).toBe("'@handle")
  })

  it('leaves numbers and empty cells plain, ends lines with CRLF', () => {
    expect(
      toCsv([
        ['a', 1, null],
        ['b', 2.5, ''],
      ]),
    ).toBe('a,1,\r\nb,2.5,\r\n')
  })
})

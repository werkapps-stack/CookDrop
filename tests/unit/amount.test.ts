import { describe, expect, it } from 'vitest'
import { formatAmount, parseAmount } from '@/lib/recipes/amount'

describe('parseAmount', () => {
  it.each([
    ['2', 2],
    ['0.5', 0.5],
    ['0,5', 0.5],
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    ['½', 0.5],
    ['1½', 1.5],
    ['1 ½', 1.5],
    ['¾', 0.75],
    ['2-3', 2],
    ['  250 ', 250],
    ['1/3', 0.3333],
  ])('%j → %d', (text, value) => {
    expect(parseAmount(text)).toBe(value)
  })

  it.each(['', 'abc', '0', '1/0', '-2'])('%j → null', (text) => {
    expect(parseAmount(text)).toBeNull()
  })
})

describe('formatAmount', () => {
  it.each([
    [null, ''],
    [2, '2'],
    [0.5, '½'],
    [1.5, '1½'],
    [0.3333, '⅓'],
    [2.25, '2¼'],
    [0.6667, '⅔'],
    [0.2, '0.2'],
    [1.125, '1.13'],
  ])('%j → %j', (value, text) => {
    expect(formatAmount(value)).toBe(text)
  })
})

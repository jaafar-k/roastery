import { describe, expect, it } from 'vitest'
import {
  cartSubtotal,
  cartTotal,
  cartTotalsForPayIn,
  isInsufficientStock,
  lineTotal,
  upsertCartLine,
  type CartLine,
} from './cart'
import type { Product } from '@/types/products'

const product = {
  id: 'p1',
  sku: 'BLEND',
  name: 'House Blend',
  soldBy: 'weight',
  displayUnit: 'kg',
  sellingPrice: 20,
  quantityOnHandDisplay: 1,
} as Product

describe('cart calculations', () => {
  it('computes line and cart totals', () => {
    const lines: CartLine[] = [
      {
        productId: 'p1',
        sku: 'BLEND',
        name: 'House Blend',
        soldBy: 'weight',
        displayUnit: 'kg',
        unitPrice: 20,
        quantityDisplay: 1.5,
        stockOnHandDisplay: 2,
      },
    ]
    expect(lineTotal(lines[0]!)).toBe(30)
    expect(cartSubtotal(lines)).toBe(30)
    expect(cartTotal(lines, 5)).toBe(25)
  })

  it('flags insufficient stock when qty exceeds on hand', () => {
    const line: CartLine = {
      productId: 'p1',
      sku: 'BLEND',
      name: 'House Blend',
      soldBy: 'weight',
      displayUnit: 'kg',
      unitPrice: 20,
      quantityDisplay: 1.1,
      stockOnHandDisplay: 1,
    }
    expect(isInsufficientStock(line)).toBe(true)
    expect(isInsufficientStock({ ...line, quantityDisplay: 1 })).toBe(false)
  })

  it('merges duplicate products on scan', () => {
    const once = upsertCartLine([], product, 1)
    const twice = upsertCartLine(once, product, 0.5)
    expect(twice).toHaveLength(1)
    expect(twice[0]?.quantityDisplay).toBe(1.5)
  })

  it('applies secondary discount in secondary units without FX round-trip drift', () => {
    const lines: CartLine[] = [
      {
        productId: 'p1',
        sku: 'BLEND',
        name: 'House Blend',
        soldBy: 'weight',
        displayUnit: 'kg',
        unitPrice: 4.8,
        quantityDisplay: 1,
      },
    ]
    const secondary = { code: 'LBP', decimals: 0, rounding: 'awayFromZero' }
    const rate = 89_000
    // $4.80 → 427,200 L.L; discount 27,200 L.L → 400,000 L.L
    const totals = cartTotalsForPayIn(lines, 27_200, 'LBP', rate, secondary)
    expect(totals.subtotalUsd).toBe(4.8)
    expect(totals.totalPayIn).toBe(400_000)
    expect(Math.round(totals.totalUsd * rate)).toBe(400_000)
  })
})

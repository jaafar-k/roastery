import { toSecondary, toUsd, roundUsd } from '@/lib/money'
import type { CurrencyCode, CurrencyInfo } from '@/types/fx'
import type { Product } from '@/types/products'

export type CartLine = {
  productId: string
  sku: string
  name: string
  soldBy: Product['soldBy']
  displayUnit: Product['displayUnit']
  unitPrice: number
  quantityDisplay: number
  /** Available stock in display units when the line was last synced from catalog. */
  stockOnHandDisplay: number
}

/** True when cart qty exceeds on-hand stock (display units). */
export function isInsufficientStock(line: CartLine): boolean {
  return roundQty(line.quantityDisplay) > roundQty(line.stockOnHandDisplay)
}

export type PayInTotals = {
  /** Ledger subtotal in USD. */
  subtotalUsd: number
  /** Discount in USD (for API). */
  discountUsd: number
  /** Amount due in USD (for API / Money). */
  totalUsd: number
  /** Amount due in the Pay-in currency (exact for cash tender). */
  totalPayIn: number
}

export function lineTotal(line: CartLine): number {
  return roundMoney(line.quantityDisplay * line.unitPrice)
}

export function cartSubtotal(lines: CartLine[]): number {
  return roundMoney(lines.reduce((sum, line) => sum + lineTotal(line), 0))
}

export function cartTotal(lines: CartLine[], discount: number): number {
  const subtotal = cartSubtotal(lines)
  const safeDiscount = Math.min(Math.max(discount, 0), subtotal)
  return roundMoney(subtotal - safeDiscount)
}

/**
 * Totals with discount typed in Pay-in currency.
 * Secondary: subtract in secondary first so 427200 − 27200 = 400000 L.L (not USD round-trip drift).
 */
export function cartTotalsForPayIn(
  lines: CartLine[],
  discountInput: number,
  payInCurrency: CurrencyCode,
  ratePerUsd: number,
  secondary: Pick<CurrencyInfo, 'code' | 'decimals' | 'rounding'>,
): PayInTotals {
  const subtotalUsd = cartSubtotal(lines)
  const raw = Number.isFinite(discountInput) ? discountInput : 0

  if (payInCurrency === secondary.code) {
    const subtotalSec = toSecondary(subtotalUsd, ratePerUsd, secondary)
    const discountSec = Math.min(Math.max(raw, 0), subtotalSec)
    const totalSec = subtotalSec - discountSec
    const totalUsd = toUsd(totalSec, secondary.code, ratePerUsd, secondary.code)
    const discountUsd = roundUsd(Math.max(0, subtotalUsd - totalUsd))
    return { subtotalUsd, discountUsd, totalUsd, totalPayIn: totalSec }
  }

  const discountUsd = Math.min(Math.max(raw, 0), subtotalUsd)
  const totalUsd = roundMoney(subtotalUsd - discountUsd)
  return { subtotalUsd, discountUsd, totalUsd, totalPayIn: totalUsd }
}

export function upsertCartLine(lines: CartLine[], product: Product, quantityDisplay: number): CartLine[] {
  const stock = product.quantityOnHandDisplay
  const existing = lines.find((l) => l.productId === product.id)
  if (existing) {
    return lines.map((l) =>
      l.productId === product.id
        ? {
            ...l,
            quantityDisplay: roundQty(l.quantityDisplay + quantityDisplay),
            stockOnHandDisplay: stock,
            unitPrice: product.sellingPrice,
          }
        : l,
    )
  }

  return [
    ...lines,
    {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      soldBy: product.soldBy,
      displayUnit: product.displayUnit,
      unitPrice: product.sellingPrice,
      quantityDisplay: roundQty(quantityDisplay),
      stockOnHandDisplay: stock,
    },
  ]
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

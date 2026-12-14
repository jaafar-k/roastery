import { toSecondary, toUsd } from '@/lib/money'
import type { CurrencyCode, MoneySettings } from '@/types/fx'
import type { Product } from '@/types/products'

export type ProductForm = {
  sku: string
  barcode: string
  name: string
  kind: Product['kind']
  soldBy: Product['soldBy']
  purchaseCost: string
  sellingPrice: string
  /** Currency the sellingPrice field is currently expressed in. */
  priceCurrency: CurrencyCode
  minStock: string
  displayUnit: Product['displayUnit']
  categoryId: string
}

export const emptyProductForm: ProductForm = {
  sku: '',
  barcode: '',
  name: '',
  kind: 'finished',
  soldBy: 'weight',
  purchaseCost: '0',
  sellingPrice: '0',
  priceCurrency: 'USD',
  minStock: '0',
  displayUnit: 'kg',
  categoryId: '',
}

export function productToForm(p: Product): ProductForm {
  return {
    sku: p.sku,
    barcode: p.barcode ?? '',
    name: p.name,
    kind: p.kind,
    soldBy: p.soldBy,
    purchaseCost: String(p.purchaseCost),
    sellingPrice: String(p.sellingPrice),
    priceCurrency: 'USD',
    minStock: String(p.minStockDisplay),
    displayUnit: p.displayUnit,
    categoryId: p.categoryId ?? '',
  }
}

/** Convert displayed selling price into USD for the API. */
export function sellingPriceToUsd(form: ProductForm, money: MoneySettings): number {
  const raw = Number(form.sellingPrice) || 0
  return toUsd(raw, form.priceCurrency, money.sellRate, money.secondary.code)
}

export function productFormToBody(form: ProductForm, money: MoneySettings, isActive = true) {
  return {
    sku: form.sku,
    barcode: form.barcode || null,
    name: form.name,
    description: null,
    kind: form.kind,
    soldBy: form.soldBy,
    purchaseCost: Number(form.purchaseCost),
    sellingPrice: sellingPriceToUsd(form, money),
    minStock: Number(form.minStock),
    displayUnit: form.soldBy === 'piece' ? 'pcs' : form.displayUnit,
    categoryId: form.categoryId || null,
    imagePath: null,
    isActive,
  }
}

/** Switch price field currency while keeping the same USD value. */
export function retargetPriceCurrency(
  form: ProductForm,
  next: CurrencyCode,
  money: MoneySettings,
): ProductForm {
  if (next === form.priceCurrency) return form
  const usd = sellingPriceToUsd(form, money)
  const display =
    next === money.secondary.code
      ? toSecondary(usd, money.sellRate, money.secondary)
      : usd
  return { ...form, priceCurrency: next, sellingPrice: String(display) }
}

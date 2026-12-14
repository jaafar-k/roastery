export type CurrencyCode = string

export type CurrencyInfo = {
  code: string
  name: string
  symbol: string
  symbolAr?: string | null
  decimals: number
  rounding: string
  minAmount: number
  maxAmount: number | null
}

export type MoneySettings = {
  base: CurrencyInfo
  secondary: CurrencyInfo
  buyRate: number
  sellRate: number
}

/** @deprecated Prefer MoneySettings; kept for callers that only need rates. */
export type FxRates = {
  buyRate: number
  sellRate: number
}

export const DEFAULT_SECONDARY: CurrencyInfo = {
  code: 'LBP',
  name: 'Lebanese Pound',
  symbol: 'L.L',
  symbolAr: 'ل.ل',
  decimals: 0,
  rounding: 'awayFromZero',
  minAmount: 0,
  maxAmount: null,
}

export const DEFAULT_BASE: CurrencyInfo = {
  code: 'USD',
  name: 'US Dollar',
  symbol: '$',
  symbolAr: null,
  decimals: 2,
  rounding: 'awayFromZero',
  minAmount: 0,
  maxAmount: null,
}

export const DEFAULT_MONEY: MoneySettings = {
  base: DEFAULT_BASE,
  secondary: DEFAULT_SECONDARY,
  buyRate: 89500,
  sellRate: 89000,
}

export const DEFAULT_FX: FxRates = {
  buyRate: DEFAULT_MONEY.buyRate,
  sellRate: DEFAULT_MONEY.sellRate,
}

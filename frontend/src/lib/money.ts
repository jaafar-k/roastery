import { formatNumber } from '@/i18n/locale'
import type { CurrencyCode, CurrencyInfo, FxRates, MoneySettings } from '@/types/fx'
import { DEFAULT_MONEY } from '@/types/fx'

function roundAmount(value: number, decimals: number, rounding = 'awayFromZero'): number {
  const factor = 10 ** Math.max(0, Math.min(6, decimals))
  const scaled = value * factor
  let rounded: number
  switch (rounding) {
    case 'toEven':
    case 'bankers':
      rounded = Math.round(scaled) // JS round is half-up toward +inf; good enough for UI
      break
    case 'down':
    case 'toZero':
      rounded = scaled < 0 ? Math.ceil(scaled) : Math.floor(scaled)
      break
    default:
      rounded = Math.round(scaled)
  }
  return rounded / factor
}

/** Convert tendered amount to USD. rate = secondary per 1 USD. */
export function toUsd(
  amount: number,
  currency: CurrencyCode,
  ratePerUsd: number,
  secondaryCode = 'LBP',
): number {
  if (currency !== secondaryCode) return roundUsd(amount)
  if (ratePerUsd <= 0) return 0
  return roundUsd(amount / ratePerUsd)
}

/** USD → secondary using rate + currency decimals. */
export function toSecondary(
  usd: number,
  ratePerUsd: number,
  secondary: Pick<CurrencyInfo, 'decimals' | 'rounding'> = DEFAULT_MONEY.secondary,
): number {
  if (ratePerUsd <= 0) return 0
  return roundAmount(usd * ratePerUsd, secondary.decimals, secondary.rounding)
}

/** @deprecated use toSecondary */
export function toLbp(usd: number, rateLbpPerUsd: number): number {
  return toSecondary(usd, rateLbpPerUsd, { decimals: 0, rounding: 'awayFromZero' })
}

export function roundUsd(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e6) / 1e6
}

export function displaySecondary(
  usd: number,
  settings: MoneySettings,
  side: 'sell' | 'buy' = 'sell',
): number {
  const rate = side === 'buy' ? settings.buyRate : settings.sellRate
  return toSecondary(usd, rate, settings.secondary)
}

/** Customer-facing LBP uses sell rate; supplier-facing uses buy rate. */
export function displayLbp(usd: number, rates: FxRates, side: 'sell' | 'buy' = 'sell'): number {
  return toLbp(usd, side === 'buy' ? rates.buyRate : rates.sellRate)
}

export function formatUsd(value: number, locale: string): string {
  return `$${formatNumber(value, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatSecondary(
  value: number,
  locale: string,
  secondary: CurrencyInfo = DEFAULT_MONEY.secondary,
): string {
  const n = formatNumber(value, locale, {
    minimumFractionDigits: secondary.decimals,
    maximumFractionDigits: secondary.decimals,
  })
  const symbol =
    locale.startsWith('ar') && secondary.symbolAr ? secondary.symbolAr : secondary.symbol
  return `${n} ${symbol}`
}

/** @deprecated use formatSecondary */
export function formatLbp(value: number, locale: string): string {
  return formatSecondary(value, locale, DEFAULT_MONEY.secondary)
}

export function formatMoneyDual(
  usd: number,
  locale: string,
  settingsOrRates: MoneySettings | FxRates,
  side: 'sell' | 'buy' = 'sell',
): string {
  const settings: MoneySettings =
    'secondary' in settingsOrRates
      ? settingsOrRates
      : { ...DEFAULT_MONEY, buyRate: settingsOrRates.buyRate, sellRate: settingsOrRates.sellRate }
  const sec = displaySecondary(usd, settings, side)
  return `${formatUsd(usd, locale)} · ${formatSecondary(sec, locale, settings.secondary)}`
}

import { useTranslation } from 'react-i18next'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { displaySecondary, formatMoneyDual, formatSecondary, formatUsd } from '@/lib/money'
import { normalizeLocale } from '@/i18n/locale'
import { cn } from '@/lib/utils'

type Props = {
  /** Amount in USD (ledger base). */
  usd: number
  /** sell = customer-facing; buy = supplier-facing. */
  side?: 'sell' | 'buy'
  /** Show only USD, only secondary, or both. */
  mode?: 'dual' | 'usd' | 'secondary' | 'lbp'
  className?: string
}

/** Renders money with current FX (USD base + secondary equivalent). */
export function Money({ usd, side = 'sell', mode = 'dual', className }: Props) {
  const { i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const settings = useMoneySettingsValue()
  const secondaryAmount = displaySecondary(usd, settings, side)

  const text =
    mode === 'usd'
      ? formatUsd(usd, locale)
      : mode === 'secondary' || mode === 'lbp'
        ? formatSecondary(secondaryAmount, locale, settings.secondary)
        : formatMoneyDual(usd, locale, settings, side)

  return (
    <span className={cn('tabular-nums', className)} title={formatMoneyDual(usd, locale, settings, side)}>
      {text}
    </span>
  )
}

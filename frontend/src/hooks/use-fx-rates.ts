import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { DEFAULT_FX, DEFAULT_MONEY, type FxRates, type MoneySettings } from '@/types/fx'

/** Full money / secondary-currency settings. */
export function useMoneySettings() {
  return useQuery({
    queryKey: ['money-settings'],
    queryFn: () => api<MoneySettings>('/api/settings/currency'),
    staleTime: 30_000,
    placeholderData: DEFAULT_MONEY,
  })
}

export function useMoneySettingsValue(): MoneySettings {
  const q = useMoneySettings()
  return q.data ?? DEFAULT_MONEY
}

/** Current rates (derived from money settings). */
export function useFxRates() {
  const money = useMoneySettings()
  return {
    ...money,
    data: money.data
      ? ({ buyRate: money.data.buyRate, sellRate: money.data.sellRate } satisfies FxRates)
      : DEFAULT_FX,
  }
}

export function useFxRatesValue(): FxRates {
  const money = useMoneySettingsValue()
  return { buyRate: money.buyRate, sellRate: money.sellRate }
}

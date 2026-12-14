import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PageHeader } from '@/components/ui/page-header'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/use-auth'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { formatNumber, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import { DEFAULT_MONEY, type MoneySettings } from '@/types/fx'

type VersionInfo = {
  name: string
  version: string
  environment: string
}

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const { hasPermission } = useAuth()
  const canManage = hasPermission('settings.manage')
  const { canInstall, installed, install } = usePwaInstall()
  const queryClient = useQueryClient()

  const [code, setCode] = useState(DEFAULT_MONEY.secondary.code)
  const [name, setName] = useState(DEFAULT_MONEY.secondary.name)
  const [symbol, setSymbol] = useState(DEFAULT_MONEY.secondary.symbol)
  const [symbolAr, setSymbolAr] = useState(DEFAULT_MONEY.secondary.symbolAr ?? '')
  const [decimals, setDecimals] = useState(String(DEFAULT_MONEY.secondary.decimals))
  const [rounding, setRounding] = useState(DEFAULT_MONEY.secondary.rounding)
  const [minAmount, setMinAmount] = useState(String(DEFAULT_MONEY.secondary.minAmount))
  const [maxAmount, setMaxAmount] = useState('')
  const [buyRate, setBuyRate] = useState(String(DEFAULT_MONEY.buyRate))
  const [sellRate, setSellRate] = useState(String(DEFAULT_MONEY.sellRate))
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const versionQuery = useQuery({
    queryKey: ['version'],
    queryFn: () => api<VersionInfo>('/api/version'),
    staleTime: 60_000,
  })

  const currencyQuery = useQuery({
    queryKey: ['money-settings'],
    queryFn: () => api<MoneySettings>('/api/settings/currency'),
  })

  useEffect(() => {
    const m = currencyQuery.data
    if (!m) return
    setCode(m.secondary.code)
    setName(m.secondary.name)
    setSymbol(m.secondary.symbol)
    setSymbolAr(m.secondary.symbolAr ?? '')
    setDecimals(String(m.secondary.decimals))
    setRounding(m.secondary.rounding)
    setMinAmount(String(m.secondary.minAmount))
    setMaxAmount(m.secondary.maxAmount == null ? '' : String(m.secondary.maxAmount))
    setBuyRate(String(m.buyRate))
    setSellRate(String(m.sellRate))
  }, [currencyQuery.data])

  const saveCurrency = useMutation({
    mutationFn: () =>
      api<MoneySettings>('/api/settings/currency', {
        method: 'PUT',
        body: {
          code,
          name,
          symbol,
          symbolAr: symbolAr || null,
          decimals: Number(decimals),
          rounding,
          minAmount: Number(minAmount) || 0,
          maxAmount: maxAmount.trim() === '' ? null : Number(maxAmount),
          buyRate: Number(buyRate),
          sellRate: Number(sellRate),
        },
      }),
    onSuccess: async () => {
      setMessage(t('fx.saved'))
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['money-settings'] }),
        queryClient.invalidateQueries({ queryKey: ['fx-rates'] }),
      ])
    },
    onError: (err: Error) => {
      setError(err.message)
      setMessage(null)
    },
  })

  function onSave(e: FormEvent) {
    e.preventDefault()
    saveCurrency.mutate()
  }

  const buyLabel = formatNumber(Number(buyRate) || 0, locale, { maximumFractionDigits: 0 })
  const sellLabel = formatNumber(Number(sellRate) || 0, locale, { maximumFractionDigits: 0 })
  const secSym = locale === 'ar' && symbolAr ? symbolAr : symbol || code

  return (
    <div className="ui-scroll-page">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="ui-card mt-4 max-w-lg space-y-4 p-4 sm:p-5">
        <div className="space-y-2">
          <LanguageSwitcher />
          <p className="text-sm text-[var(--color-ink-muted)]">{t('settings.languageHelp')}</p>
        </div>
        <div className="space-y-2 border-t border-[var(--color-line)] pt-4">
          <ThemeSwitcher />
          <p className="text-sm text-[var(--color-ink-muted)]">{t('settings.themeHelp')}</p>
        </div>
      </div>

      <div className="ui-card mt-4 max-w-lg space-y-3 p-4 sm:p-5">
        <div>
          <div className="text-sm font-semibold">{t('fx.title')}</div>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">{t('fx.subtitle')}</p>
        </div>
        <div className="rounded-[var(--radius-md)] bg-[var(--color-accent-soft)]/50 px-3 py-2 text-sm">
          <div>{t('fx.currentBuy', { rate: buyLabel, symbol: secSym })}</div>
          <div className="mt-0.5">{t('fx.currentSell', { rate: sellLabel, symbol: secSym })}</div>
        </div>

        {canManage ? (
          <form onSubmit={onSave} className="space-y-3 border-t border-[var(--color-line)] pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t('fx.secondarySection')}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="cur-code">{t('fx.code')}</Label>
                <Input id="cur-code" required value={code} onChange={(e) => setCode(e.target.value)} className="mt-1.5 font-mono" />
              </div>
              <div>
                <Label htmlFor="cur-name">{t('fx.name')}</Label>
                <Input id="cur-name" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="cur-symbol">{t('fx.symbol')}</Label>
                <Input id="cur-symbol" required value={symbol} onChange={(e) => setSymbol(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="cur-symbol-ar">{t('fx.symbolAr')}</Label>
                <Input id="cur-symbol-ar" value={symbolAr} onChange={(e) => setSymbolAr(e.target.value)} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="cur-decimals">{t('fx.decimals')}</Label>
                <Input
                  id="cur-decimals"
                  type="number"
                  min={0}
                  max={6}
                  required
                  value={decimals}
                  onChange={(e) => setDecimals(e.target.value)}
                  className="mt-1.5 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="cur-rounding">{t('fx.rounding')}</Label>
                <Select
                  id="cur-rounding"
                  value={rounding}
                  onChange={setRounding}
                  options={[
                    { value: 'awayFromZero', label: t('fx.roundingAway') },
                    { value: 'toEven', label: t('fx.roundingEven') },
                    { value: 'down', label: t('fx.roundingDown') },
                  ]}
                />
              </div>
              <div>
                <Label htmlFor="cur-min">{t('fx.minAmount')}</Label>
                <Input
                  id="cur-min"
                  inputMode="decimal"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  className="mt-1.5 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="cur-max">{t('fx.maxAmount')}</Label>
                <Input
                  id="cur-max"
                  inputMode="decimal"
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                  placeholder={t('fx.maxUnlimited')}
                  className="mt-1.5 font-mono"
                />
              </div>
            </div>

            <p className="pt-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t('fx.ratesSection')}
            </p>
            <div>
              <Label htmlFor="buy-rate">{t('fx.buyRate')}</Label>
              <Input
                id="buy-rate"
                inputMode="decimal"
                required
                value={buyRate}
                onChange={(e) => setBuyRate(e.target.value)}
                className="mt-1.5 font-mono"
              />
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">{t('fx.buyHelp')}</p>
            </div>
            <div>
              <Label htmlFor="sell-rate">{t('fx.sellRate')}</Label>
              <Input
                id="sell-rate"
                inputMode="decimal"
                required
                value={sellRate}
                onChange={(e) => setSellRate(e.target.value)}
                className="mt-1.5 font-mono"
              />
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">{t('fx.sellHelp')}</p>
            </div>

            {message ? <p className="text-sm text-[var(--color-accent)]">{message}</p> : null}
            {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
            <Button type="submit" disabled={saveCurrency.isPending}>
              {saveCurrency.isPending ? t('common.loading') : t('common.save')}
            </Button>
          </form>
        ) : null}
      </div>

      <div className="ui-card mt-4 max-w-lg space-y-3 p-4 sm:p-5">
        <div className="text-sm font-semibold">{t('settings.appSection')}</div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-[var(--color-ink-muted)]">{t('settings.serverVersion')}</span>
          <span className="font-mono">
            {versionQuery.isLoading
              ? t('common.loading')
              : (versionQuery.data?.version ?? t('settings.unknownVersion'))}
          </span>
        </div>
        {installed ? (
          <p className="text-sm text-[var(--color-ink-muted)]">{t('settings.installed')}</p>
        ) : (
          <>
            <p className="text-sm text-[var(--color-ink-muted)]">{t('common.installHint')}</p>
            {canInstall ? (
              <Button type="button" onClick={() => void install()}>
                {t('common.installApp')}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}

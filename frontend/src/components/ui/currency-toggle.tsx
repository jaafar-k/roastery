import { useTranslation } from 'react-i18next'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { normalizeLocale } from '@/i18n/locale'
import type { CurrencyCode } from '@/types/fx'
import { cn } from '@/lib/utils'

type Props = {
  value: CurrencyCode
  onChange: (value: CurrencyCode) => void
  className?: string
}

/** Compact USD / secondary tender switch. */
export function CurrencyToggle({ value, onChange, className }: Props) {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const money = useMoneySettingsValue()
  const secLabel =
    locale === 'ar' && money.secondary.symbolAr
      ? money.secondary.symbolAr
      : money.secondary.symbol || money.secondary.code

  return (
    <div
      className={cn(
        'inline-flex rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] p-0.5',
        className,
      )}
      role="group"
      aria-label={t('fx.currency')}
    >
      {(
        [
          { code: money.base.code, label: t('fx.usd') },
          { code: money.secondary.code, label: secLabel },
        ] as const
      ).map((opt) => (
        <button
          key={opt.code}
          type="button"
          className={cn(
            'min-h-8 rounded-[calc(var(--radius-md)-2px)] px-2.5 text-xs font-semibold transition-colors',
            value === opt.code
              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
              : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]',
          )}
          aria-pressed={value === opt.code}
          onClick={() => onChange(opt.code)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

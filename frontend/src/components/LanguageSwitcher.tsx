import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { applyDocumentLocale, normalizeLocale, persistLocale, type AppLocale } from '@/i18n/locale'

type Props = {
  className?: string
  compact?: boolean
  /** Icon-only toggle between locales (for tight chrome like the sidebar footer). */
  iconOnly?: boolean
  tone?: 'light' | 'dark'
}

export function LanguageSwitcher({
  className,
  compact = false,
  iconOnly = false,
  tone = 'light',
}: Props) {
  const { t, i18n } = useTranslation()
  const current = normalizeLocale(i18n.language)

  async function onChange(next: AppLocale) {
    if (next === current) return
    persistLocale(next)
    applyDocumentLocale(next)
    await i18n.changeLanguage(next)
  }

  const dark = tone === 'dark'

  if (iconOnly) {
    const next: AppLocale = current === 'en' ? 'ar' : 'en'
    const nextLabel = next === 'ar' ? t('common.arabic') : t('common.english')
    return (
      <button
        type="button"
        className={cn(
          'inline-grid size-9 place-items-center rounded-[var(--radius-md)] transition-colors',
          dark
            ? 'text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-[#fffaf4]'
            : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-ink)]',
          className,
        )}
        aria-label={`${t('common.language')}: ${nextLabel}`}
        title={nextLabel}
        onClick={() => void onChange(next)}
      >
        <Languages className="size-4" />
      </button>
    )
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {!compact ? (
        <span className={cn('text-xs', dark ? 'text-[var(--color-sidebar-muted)]' : 'text-[var(--color-ink-muted)]')}>
          {t('common.language')}
        </span>
      ) : null}
      <div
        className={cn(
          'inline-flex rounded-[var(--radius-md)] p-0.5',
          dark
            ? 'border border-white/15 bg-white/10'
            : 'border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] shadow-[var(--shadow-soft)]',
        )}
      >
        <button
          type="button"
          className={cn(
            'rounded-[calc(var(--radius-md)-2px)] px-2.5 py-1 text-xs font-medium transition-colors',
            current === 'en'
              ? dark
                ? 'bg-[var(--color-sidebar-active)] text-[#fffaf4]'
                : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
              : dark
                ? 'text-[var(--color-sidebar-muted)] hover:text-[#fffaf4]'
                : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]',
          )}
          onClick={() => void onChange('en')}
        >
          {t('common.english')}
        </button>
        <button
          type="button"
          className={cn(
            'rounded-[calc(var(--radius-md)-2px)] px-2.5 py-1 text-xs font-medium transition-colors',
            current === 'ar'
              ? dark
                ? 'bg-[var(--color-sidebar-active)] text-[#fffaf4]'
                : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
              : dark
                ? 'text-[var(--color-sidebar-muted)] hover:text-[#fffaf4]'
                : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]',
          )}
          onClick={() => void onChange('ar')}
        >
          {t('common.arabic')}
        </button>
      </div>
    </div>
  )
}

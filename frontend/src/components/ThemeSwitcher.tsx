import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/utils'
import type { ThemePreference } from '@/theme/theme'

type Props = {
  className?: string
  /** Icon-only cycle control for tight chrome (sidebar footer). */
  iconOnly?: boolean
  tone?: 'light' | 'dark'
}

const OPTIONS: ThemePreference[] = ['light', 'dark', 'system']

function ThemeIcon({ preference, className }: { preference: ThemePreference; className?: string }) {
  if (preference === 'dark') return <Moon className={className} />
  if (preference === 'system') return <Monitor className={className} />
  return <Sun className={className} />
}

export function ThemeSwitcher({ className, iconOnly = false, tone = 'light' }: Props) {
  const { t } = useTranslation()
  const { preference, setPreference, cycle } = useTheme()
  const dark = tone === 'dark'

  if (iconOnly) {
    const label = t(`settings.themes.${preference}`)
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
        aria-label={`${t('settings.theme')}: ${label}`}
        title={label}
        onClick={cycle}
      >
        <ThemeIcon preference={preference} className="size-4" />
      </button>
    )
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span className={cn('text-xs', dark ? 'text-[var(--color-sidebar-muted)]' : 'text-[var(--color-ink-muted)]')}>
        {t('settings.theme')}
      </span>
      <div
        className={cn(
          'inline-flex rounded-[var(--radius-md)] p-0.5',
          dark
            ? 'border border-white/15 bg-white/10'
            : 'border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] shadow-[var(--shadow-soft)]',
        )}
      >
        {OPTIONS.map((option) => {
          const active = preference === option
          return (
            <button
              key={option}
              type="button"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-[calc(var(--radius-md)-2px)] px-2.5 py-1.5 text-xs font-medium transition-colors',
                active
                  ? dark
                    ? 'bg-[var(--color-sidebar-active)] text-[#fffaf4]'
                    : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  : dark
                    ? 'text-[var(--color-sidebar-muted)] hover:text-[#fffaf4]'
                    : 'text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]',
              )}
              aria-pressed={active}
              onClick={() => setPreference(option)}
            >
              <ThemeIcon preference={option} className="size-3.5" />
              {t(`settings.themes.${option}`)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

import { useTranslation } from 'react-i18next'

export function PlaceholderPage({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation()
  return (
    <div>
      <h1 className="ui-page-title">{t(titleKey)}</h1>
      <p className="mt-2 text-sm text-[var(--color-ink-muted)]">{t('placeholder.comingSoon')}</p>
    </div>
  )
}

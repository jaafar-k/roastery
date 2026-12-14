import { Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from './button'

type Props = {
  count: number
  onClear: () => void
  onDelete: () => void
  busy?: boolean
}

export function SelectionToolbar({ count, onClear, onDelete, busy = false }: Props) {
  const { t } = useTranslation()
  if (count <= 0) return null

  return (
    <div className="z-10 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2.5 shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{t('common.selectedCount', { count })}</span>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs text-[var(--color-ink-muted)] underline-offset-2 hover:underline"
          onClick={onClear}
        >
          <X className="size-3.5" />
          {t('common.clearSelection')}
        </button>
      </div>
      <Button type="button" variant="danger" size="sm" disabled={busy} onClick={onDelete}>
        <Trash2 className="size-4" />
        {t('common.deleteSelected')}
      </Button>
    </div>
  )
}

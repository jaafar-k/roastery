import { useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { usePresence } from '@/hooks/use-presence'
import { Button } from './button'
import { cn } from '@/lib/utils'

type Props = {
  open: boolean
  title: string
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: Props) {
  const { t } = useTranslation()
  const { mounted, shown } = usePresence(open, 160)

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4">
      <button
        type="button"
        className={cn('ui-modal-backdrop absolute inset-0 bg-[rgb(42_26_20_/45%)]', shown && 'ui-modal-open')}
        aria-label={t('common.cancel')}
        onClick={onCancel}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className={cn(
          'ui-modal-panel relative w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-lift)]',
          shown && 'ui-modal-open',
        )}
      >
        <h3 id="confirm-title" className="text-base font-semibold">
          {title}
        </h3>
        {description ? <div className="mt-2 text-sm text-[var(--color-ink-muted)]">{description}</div> : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button type="button" variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? t('common.loading') : (confirmLabel ?? t('common.delete'))}
          </Button>
        </div>
      </div>
    </div>
  )
}

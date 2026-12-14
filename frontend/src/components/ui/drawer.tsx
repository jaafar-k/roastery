import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

const DRAWER_MS = 240

type Props = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  className?: string
}

export function Drawer({ open, title, onClose, children, footer, className }: Props) {
  const { t } = useTranslation()
  const [mounted, setMounted] = useState(open)
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    if (open) {
      setMounted(true)
      const id = requestAnimationFrame(() => {
        requestAnimationFrame(() => setEntered(true))
      })
      return () => cancelAnimationFrame(id)
    }

    setEntered(false)
    const timer = window.setTimeout(() => setMounted(false), DRAWER_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!mounted) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mounted, onClose])

  useEffect(() => {
    if (!mounted) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [mounted])

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        className={cn('ui-drawer-backdrop absolute inset-0 bg-[rgb(42_26_20_/45%)]', entered && 'ui-drawer-open')}
        aria-label={t('common.close')}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'ui-drawer-panel relative flex h-full w-full max-w-lg flex-col border-s border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-lift)]',
          entered && 'ui-drawer-open',
          className,
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3">
          <h2 className="truncate text-lg font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-ink)]"
            onClick={onClose}
            aria-label={t('common.close')}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-[var(--color-line)] bg-[var(--color-secondary)]/30 px-4 py-3">{footer}</div>
        ) : null}
      </aside>
    </div>
  )
}

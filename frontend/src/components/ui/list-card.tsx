import { Trash2 } from 'lucide-react'
import {
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

const LONG_PRESS_MS = 480

type ListCardProps = {
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  children?: ReactNode
  onOpen?: () => void
  onDelete?: () => void
  deleteLabel?: string
  selectable?: boolean
  selected?: boolean
  /** When true, short taps toggle selection instead of opening (multi-select mode). */
  selectionActive?: boolean
  onSelectChange?: (selected: boolean) => void
  className?: string
}

/** Mobile-first list item: hold to select, delete only when selected. */
export function ListCard({
  title,
  subtitle,
  trailing,
  children,
  onOpen,
  onDelete,
  deleteLabel,
  selectable = false,
  selected = false,
  selectionActive = false,
  onSelectChange,
  className,
}: ListCardProps) {
  const { t } = useTranslation()
  const interactive = Boolean(onOpen) || selectable
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const didLongPress = useRef(false)

  function clearLongPress() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  function toggleSelect() {
    if (!selectable || !onSelectChange) return
    onSelectChange(!selected)
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!selectable || !onSelectChange) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    didLongPress.current = false
    clearLongPress()
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true
      toggleSelect()
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(12)
        } catch {
          /* ignore */
        }
      }
    }, LONG_PRESS_MS)
  }

  function onPointerUp() {
    clearLongPress()
  }

  function onPointerCancel() {
    clearLongPress()
  }

  function onClick() {
    if (didLongPress.current) {
      didLongPress.current = false
      return
    }
    if (selectable && selectionActive && onSelectChange) {
      toggleSelect()
      return
    }
    onOpen?.()
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!interactive) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (selectable && selectionActive && onSelectChange) {
        toggleSelect()
        return
      }
      onOpen?.()
    }
  }

  function handleDelete(e: MouseEvent) {
    e.stopPropagation()
    onDelete?.()
  }

  const showDelete = Boolean(onDelete) && selected

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-selected={selectable ? selected : undefined}
      onClick={onClick}
      onKeyDown={interactive ? onKeyDown : undefined}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={clearLongPress}
      onContextMenu={selectable ? (e) => e.preventDefault() : undefined}
      className={cn(
        'relative flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 shadow-[var(--shadow-soft)]',
        selectable && 'select-none touch-manipulation',
        interactive &&
          'cursor-pointer transition-colors hover:border-[var(--color-line-strong)] hover:bg-[var(--color-accent-soft)]/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]/40',
        selected && 'border-[var(--color-accent)]/40 bg-[var(--color-accent-soft)]/45',
        className,
      )}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[0.95rem] font-semibold leading-snug text-[var(--color-ink)]">
            {title}
          </div>
          {subtitle ? (
            <div className="mt-0.5 truncate text-xs text-[var(--color-ink-muted)]">{subtitle}</div>
          ) : null}
        </div>
        {trailing ? (
          <div className="shrink-0 pt-0.5 text-end text-sm font-medium tabular-nums text-[var(--color-ink)]">
            {trailing}
          </div>
        ) : null}
      </div>

      {children || showDelete ? (
        <div className="mt-2 flex min-w-0 items-end gap-1.5">
          {children ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">{children}</div>
          ) : (
            <div className="min-w-0 flex-1" />
          )}
          {showDelete ? (
            <button
              type="button"
              className="inline-grid size-8 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-danger)] hover:bg-[var(--color-accent-soft)]"
              aria-label={deleteLabel ?? t('common.delete')}
              title={deleteLabel ?? t('common.delete')}
              onClick={handleDelete}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <Trash2 className="size-3.5" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

type MetaProps = {
  label: string
  value: ReactNode
  className?: string
}

export function ListCardMeta({ label, value, className }: MetaProps) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-[0.65rem] leading-none text-[var(--color-ink-muted)]">{label}</div>
      <div className="mt-0.5 truncate text-xs font-medium tabular-nums text-[var(--color-ink)]">{value}</div>
    </div>
  )
}

/** Mobile card grid (2-up); pair with ListTableDesktop for md+. */
export function ListCardsMobile({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'ui-card-list mt-3 grid grid-cols-2 items-start content-start gap-2 md:hidden',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Desktop table shell; hidden on small screens. */
export function ListTableDesktop({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('ui-table-wrap mt-3 hidden md:block', className)}>{children}</div>
}

export function ListEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-[var(--radius-lg)] border border-dashed border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-5 text-center text-sm text-[var(--color-ink-muted)] md:hidden">
      {children}
    </p>
  )
}

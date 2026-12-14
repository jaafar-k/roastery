import { Trash2 } from 'lucide-react'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/** Shared select-column padding so header + body checkboxes share an edge. */
const selectCellClass = 'w-10 px-3 py-1.5 align-middle'
const actionCellClass = 'w-12 px-2 py-1.5 align-middle text-end'

type Props = {
  children: ReactNode
  onOpen: () => void
  onDelete?: () => void
  selectable?: boolean
  selected?: boolean
  onSelectChange?: (selected: boolean) => void
  className?: string
  deleteLabel?: string
}

/** Clickable table row with optional selection checkbox and hover delete. */
export function DataRow({
  children,
  onOpen,
  onDelete,
  selectable = false,
  selected = false,
  onSelectChange,
  className,
  deleteLabel,
}: Props) {
  const { t } = useTranslation()

  function onKeyDown(e: KeyboardEvent<HTMLTableRowElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen()
    }
  }

  function handleDelete(e: MouseEvent) {
    e.stopPropagation()
    onDelete?.()
  }

  return (
    <tr
      role="button"
      tabIndex={0}
      aria-selected={selectable ? selected : undefined}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className={cn(
        'group border-b border-[var(--color-line)] last:border-0 hover:bg-[var(--color-accent-soft)]/50 focus-visible:bg-[var(--color-accent-soft)]/70 focus-visible:outline-none',
        'cursor-pointer',
        selected && 'bg-[var(--color-accent-soft)]/40',
        className,
      )}
    >
      {selectable ? (
        <td className={selectCellClass} onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-accent)]"
            checked={selected}
            aria-label={t('common.selectRow')}
            onChange={(e) => onSelectChange?.(e.target.checked)}
          />
        </td>
      ) : null}
      {children}
      {onDelete ? (
        <td className={actionCellClass} onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-danger)] opacity-100 transition-opacity hover:bg-[var(--color-accent-soft)] focus-visible:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
            aria-label={deleteLabel ?? t('common.delete')}
            title={deleteLabel ?? t('common.delete')}
            onClick={handleDelete}
          >
            <Trash2 className="size-4" />
          </button>
        </td>
      ) : null}
    </tr>
  )
}

type HeaderProps = {
  selectable?: boolean
  allSelected?: boolean
  someSelected?: boolean
  onToggleAll?: () => void
  children: ReactNode
  showActions?: boolean
}

export function DataHeaderRow({
  selectable = false,
  allSelected = false,
  someSelected = false,
  onToggleAll,
  children,
  showActions = false,
}: HeaderProps) {
  const { t } = useTranslation()

  return (
    <tr>
      {selectable ? (
        <th className={selectCellClass}>
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-accent)]"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = someSelected
            }}
            aria-label={t('common.selectAll')}
            onChange={() => onToggleAll?.()}
          />
        </th>
      ) : null}
      {children}
      {showActions ? <th className={actionCellClass} aria-label={t('common.actions')} /> : null}
    </tr>
  )
}

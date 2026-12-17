import { Check, ChevronDown } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { usePresence } from '@/hooks/use-presence'
import { cn } from '@/lib/utils'

export type SelectOption = {
  value: string
  label: string
  disabled?: boolean
}

type Props = {
  id?: string
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  required?: boolean
  /** Accessible name when no visible label is associated. */
  'aria-label'?: string
  className?: string
  /** Trigger size / density. */
  size?: 'md' | 'sm' | 'compact'
  /** Stretch trigger to full width (forms). */
  fullWidth?: boolean
  /** Menu alignment relative to the trigger. */
  align?: 'start' | 'end'
}

const MAX_VISIBLE_ITEMS = 8
/** Matches option button padding + text (~40px). */
const ITEM_HEIGHT_PX = 40
const MENU_PAD_PX = 8
const VIEWPORT_GAP_PX = 8

type MenuPlacement = {
  /** CSS top when opening down; ignored when openUp. */
  top: number
  /** CSS bottom when opening up; ignored when opening down. */
  bottom: number
  left: number
  right: number
  width: number
  maxHeight: number
  openUp: boolean
}

/** Themed listbox select — avoids native OS dropdown chrome. */
export function Select({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled = false,
  required = false,
  'aria-label': ariaLabel,
  className,
  size = 'md',
  fullWidth = true,
  align = 'start',
}: Props) {
  const [open, setOpen] = useState(false)
  const { mounted, shown } = usePresence(open)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [placement, setPlacement] = useState<MenuPlacement | null>(null)
  const listId = useId()
  const selected = options.find((o) => o.value === value)
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )

  const idealMaxHeight =
    Math.min(options.length, MAX_VISIBLE_ITEMS) * ITEM_HEIGHT_PX + MENU_PAD_PX

  function updatePlacement() {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_GAP_PX
    const spaceAbove = rect.top - VIEWPORT_GAP_PX
    const openUp = spaceBelow < idealMaxHeight && spaceAbove > spaceBelow
    const available = openUp ? spaceAbove : spaceBelow
    const maxHeight = Math.max(ITEM_HEIGHT_PX + MENU_PAD_PX, Math.min(idealMaxHeight, available))
    setPlacement({
      top: openUp ? 0 : rect.bottom + 4,
      bottom: openUp ? window.innerHeight - rect.top + 4 : 0,
      left: align === 'end' ? 0 : rect.left,
      right: align === 'end' ? window.innerWidth - rect.right : 0,
      width: rect.width,
      maxHeight,
      openUp,
    })
  }

  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null)
      return
    }
    updatePlacement()
    function onReposition() {
      updatePlacement()
    }
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placement tied to open + options/align
  }, [open, options.length, align, idealMaxHeight])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (!shown) return
    const el = listRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    el?.scrollIntoView({ block: 'nearest' })
  }, [shown, value])

  function pick(next: string) {
    onChange(next)
    setOpen(false)
  }

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(true)
    }
  }

  function onListKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    const enabled = options.map((o, i) => ({ o, i })).filter((x) => !x.o.disabled)
    if (enabled.length === 0) return
    const current = enabled.findIndex((x) => x.o.value === value)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = enabled[(current + 1) % enabled.length]
      onChange(next.o.value)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      const next = enabled[(current - 1 + enabled.length) % enabled.length]
      onChange(next.o.value)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === 'Home') {
      e.preventDefault()
      onChange(enabled[0].o.value)
    } else if (e.key === 'End') {
      e.preventDefault()
      onChange(enabled[enabled.length - 1].o.value)
    }
  }

  const menuStyle: CSSProperties | undefined = placement
    ? {
        position: 'fixed',
        top: placement.openUp ? undefined : placement.top,
        bottom: placement.openUp ? placement.bottom : undefined,
        left: align === 'end' ? undefined : placement.left,
        right: align === 'end' ? placement.right : undefined,
        width: Math.max(placement.width, 10),
        maxHeight: placement.maxHeight,
        zIndex: 80,
      }
    : undefined

  const menu = mounted && placement
    ? createPortal(
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${listId}-opt-${selectedIndex}`}
          onKeyDown={onListKeyDown}
          // Keep parent overlays from treating a menu press as an outside click.
          onMouseDown={(e) => e.stopPropagation()}
          style={menuStyle}
          className={cn(
            'ui-select-menu ui-pop overflow-y-auto overscroll-contain rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-lift)]',
            placement.openUp && 'ui-pop-up',
            align === 'end' ? 'ui-pop-end' : 'ui-pop-start',
            shown && 'ui-pop-open',
          )}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value
            return (
              <li key={opt.value || `__empty-${index}`} role="presentation">
                <button
                  id={`${listId}-opt-${index}`}
                  type="button"
                  role="option"
                  data-active={isSelected ? 'true' : undefined}
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-start text-sm transition-colors',
                    'hover:bg-[var(--color-accent-soft)] focus-visible:bg-[var(--color-accent-soft)] focus-visible:outline-none',
                    'disabled:cursor-not-allowed disabled:opacity-40',
                    isSelected && 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]',
                  )}
                  onClick={() => pick(opt.value)}
                >
                  <span className="min-w-0 truncate">{opt.label}</span>
                  {isSelected ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                </button>
              </li>
            )
          })}
        </ul>,
        document.body,
      )
    : null

  return (
    <div ref={rootRef} className={cn('relative', fullWidth && 'w-full', className)}>
      {/* Keeps native required validation for surrounding forms */}
      {required ? (
        <select
          className="pointer-events-none absolute h-px w-px opacity-0"
          tabIndex={-1}
          aria-hidden
          required
          value={value}
          onChange={() => {}}
        >
          <option value="" disabled />
          {options.map((o) => (
            <option key={o.value || '__empty'} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : null}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'ui-select-trigger inline-flex items-center justify-between gap-2 border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] text-start text-[var(--color-ink)] transition-colors',
          'hover:border-[var(--color-secondary-strong)] focus-visible:border-[var(--color-accent)] focus-visible:outline-none',
          'disabled:cursor-not-allowed disabled:opacity-50',
          fullWidth && 'w-full',
          size === 'md' && 'h-11 min-h-11 rounded-[var(--radius-md)] px-3.5 text-sm',
          size === 'sm' && 'h-9 min-h-9 rounded-[var(--radius-md)] px-2.5 text-sm',
          size === 'compact' && 'h-8 min-h-8 rounded-[var(--radius-md)] px-2 text-xs',
        )}
      >
        <span className={cn('min-w-0 truncate', !selected && 'text-[var(--color-ink-muted)]')}>
          {selected?.label ?? placeholder ?? ''}
        </span>
        <ChevronDown
          className={cn(
            'size-3.5 shrink-0 text-[var(--color-ink-muted)] transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>

      {menu}
    </div>
  )
}

/** Convenience wrapper matching a labeled form field. */
export function SelectField({
  label,
  children,
}: {
  label: ReactNode
  children: ReactNode
}) {
  return (
    <label className="block">
      {label}
      {children}
    </label>
  )
}

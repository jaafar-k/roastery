import { ArrowDownAZ, ArrowUpAZ, Check, ChevronDown, ListFilter, Search, X } from 'lucide-react'
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useMediaQuery } from '@/hooks/use-media-query'
import { usePresence } from '@/hooks/use-presence'
import { ActionLayoutProvider } from '@/components/ui/action-layout'
import { Pagination, type PaginationControls } from '@/components/ui/pagination'
import { Select } from '@/components/ui/select'
import { cn, isInsideSelectMenu } from '@/lib/utils'
import type { SortDir } from '@/hooks/use-list-controls'

/** Show filters inline on md+ when at or below this count; otherwise popover. */
const INLINE_FILTER_MAX = 3

export type ListSortOption = {
  value: string
  label: string
}

type SearchProps = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

type SortProps = {
  value: string
  onChange: (value: string) => void
  options: ListSortOption[]
  dir?: SortDir
  onToggleDir?: () => void
}

type Props = {
  title: string
  subtitle?: string
  actions?: ReactNode
  search?: SearchProps
  filters?: ReactNode
  /** Highlight the filter button when non-default filters are applied. */
  filtersActive?: boolean
  sort?: SortProps
  /** Shown only when pagination is absent (range already covers totals). */
  count?: number
  countLabel?: string
  pagination?: PaginationControls
  className?: string
}

function countFilterControls(node: ReactNode): number {
  return Children.toArray(node).reduce((n, child) => {
    if (!isValidElement(child)) return n
    if (child.type === Fragment) {
      return n + countFilterControls((child.props as { children?: ReactNode }).children)
    }
    return n + 1
  }, 0)
}

/** Unified list chrome: title/actions, then one-row search · filter · sort. */
export function ListPageHeader({
  title,
  subtitle,
  actions,
  search,
  filters,
  filtersActive = false,
  sort,
  count,
  countLabel,
  pagination,
  className,
}: Props) {
  const { t } = useTranslation()
  const isMdUp = useMediaQuery('(min-width: 768px)')
  const showCount = count != null && !pagination
  const showToolbar = Boolean(search || filters || sort || showCount || pagination)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const { mounted: filtersMounted, shown: filtersShown } = usePresence(filtersOpen)
  const filterRef = useRef<HTMLDivElement>(null)
  const filterPanelId = useId()
  const filterCount = filters ? countFilterControls(filters) : 0
  const showInlineFilters = Boolean(filters) && filterCount > 0 && filterCount <= INLINE_FILTER_MAX && isMdUp

  useEffect(() => {
    if (showInlineFilters) setFiltersOpen(false)
  }, [showInlineFilters])

  useEffect(() => {
    if (!filtersOpen) return
    function onPointerDown(e: MouseEvent) {
      if (filterRef.current?.contains(e.target as Node) || isInsideSelectMenu(e.target)) return
      setFiltersOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setFiltersOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [filtersOpen])

  const actionLayout = isMdUp ? 'toolbar' : 'fab'

  return (
    <header className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h1 className="ui-page-title">{title}</h1>
          {subtitle ? <p className="ui-page-sub max-md:hidden">{subtitle}</p> : null}
        </div>
        {actions ? (
          <ActionLayoutProvider value={actionLayout}>
            {isMdUp ? (
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>
            ) : (
              <div className="ui-fab-stack">{actions}</div>
            )}
          </ActionLayoutProvider>
        ) : null}
      </div>

      {showToolbar ? (
        <div className="space-y-2">
          <div className="ui-toolbar ui-toolbar-compact">
            {search ? (
              <label className="ui-toolbar-search">
                <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-[var(--color-ink-muted)]" />
                <input
                  type="search"
                  value={search.value}
                  onChange={(e) => search.onChange(e.target.value)}
                  placeholder={search.placeholder ?? t('common.search')}
                  className="ui-toolbar-input"
                  aria-label={search.placeholder ?? t('common.search')}
                />
              </label>
            ) : null}

            {showInlineFilters ? (
              <div className="ui-toolbar-filters-inline flex">{filters}</div>
            ) : null}

            {filters && !showInlineFilters ? (
              <div ref={filterRef} className="relative shrink-0">
                <button
                  type="button"
                  className={cn('ui-toolbar-icon-btn relative', filtersActive && 'ui-toolbar-icon-btn-active')}
                  aria-label={t('common.filters')}
                  aria-expanded={filtersOpen}
                  aria-controls={filterPanelId}
                  title={t('common.filters')}
                  onClick={() => setFiltersOpen((o) => !o)}
                >
                  <ListFilter className="size-4" />
                  {filtersActive ? (
                    <span className="absolute end-1 top-1 size-1.5 rounded-full bg-[var(--color-accent)]" />
                  ) : null}
                </button>
                {filtersMounted ? (
                  <div
                    id={filterPanelId}
                    role="dialog"
                    aria-label={t('common.filters')}
                    className={cn(
                      'ui-pop ui-pop-end absolute end-0 top-[calc(100%+0.4rem)] z-30 w-[min(18rem,calc(100vw-2rem))] rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-lift)]',
                      filtersShown && 'ui-pop-open',
                    )}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{t('common.filters')}</p>
                      <button
                        type="button"
                        className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
                        aria-label={t('common.close')}
                        onClick={() => setFiltersOpen(false)}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    <div className="ui-toolbar-filters-stack flex flex-col gap-2.5">{filters}</div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {sort ? <SortMenu sort={sort} /> : null}

            {showCount ? (
              <p className="ms-auto hidden shrink-0 text-xs tabular-nums text-[var(--color-ink-muted)] md:block">
                {countLabel ?? t('common.resultCount', { count })}
              </p>
            ) : null}

            {pagination && isMdUp ? (
              <div className="ms-auto min-w-0">
                <Pagination {...pagination} />
              </div>
            ) : null}
          </div>

          {pagination && !isMdUp ? (
            <div className="ui-toolbar ui-toolbar-compact ui-toolbar-pager">
              <Pagination {...pagination} />
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  )
}

function SortMenu({ sort }: { sort: SortProps }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { mounted, shown } = usePresence(open)
  const rootRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const selected = sort.options.find((o) => o.value === sort.value)
  const dir = sort.dir ?? 'asc'
  const canToggleDir = Boolean(sort.onToggleDir)

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        className={cn(
          'ui-toolbar-icon-btn',
          'md:inline-flex md:h-8 md:w-auto md:min-h-8 md:items-center md:gap-1.5 md:rounded-[var(--radius-md)] md:border md:border-[var(--color-line-strong)] md:bg-[var(--color-surface-raised)] md:px-2 md:text-xs md:text-[var(--color-ink)]',
          'md:hover:border-[var(--color-secondary-strong)] md:focus-visible:border-[var(--color-accent)]',
          open && 'ui-toolbar-icon-btn-active',
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('common.sortBy')}
        title={selected ? `${t('common.sortBy')}: ${selected.label}` : t('common.sortBy')}
        onClick={() => setOpen((v) => !v)}
      >
        {dir === 'desc' ? (
          <ArrowUpAZ className="size-4 shrink-0 md:size-3.5 md:text-[var(--color-ink-muted)]" aria-hidden />
        ) : (
          <ArrowDownAZ className="size-4 shrink-0 md:size-3.5 md:text-[var(--color-ink-muted)]" aria-hidden />
        )}
        <span className="hidden max-w-[8rem] truncate md:inline">
          {selected?.label ?? t('common.sortBy')}
        </span>
        <ChevronDown
          className={cn(
            'hidden size-3.5 shrink-0 text-[var(--color-ink-muted)] transition-transform md:inline',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>

      {mounted ? (
        <div
          id={menuId}
          role="menu"
          aria-label={t('common.sortBy')}
          className={cn(
            'ui-pop ui-pop-end absolute end-0 z-40 mt-1 w-[min(14rem,calc(100vw-2rem))] rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-1 shadow-[var(--shadow-lift)]',
            shown && 'ui-pop-open',
          )}
        >
          {canToggleDir ? (
            <>
              <div className="grid grid-cols-2 gap-1 p-1">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={dir === 'asc'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1.5 text-xs transition-colors',
                    dir === 'asc'
                      ? 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]'
                      : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]/60',
                  )}
                  onClick={() => {
                    if (dir !== 'asc') sort.onToggleDir?.()
                  }}
                >
                  <ArrowDownAZ className="size-3.5" aria-hidden />
                  {t('common.sortAsc')}
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={dir === 'desc'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] px-2 py-1.5 text-xs transition-colors',
                    dir === 'desc'
                      ? 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]'
                      : 'text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]/60',
                  )}
                  onClick={() => {
                    if (dir !== 'desc') sort.onToggleDir?.()
                  }}
                >
                  <ArrowUpAZ className="size-3.5" aria-hidden />
                  {t('common.sortDesc')}
                </button>
              </div>
              <div className="mx-1 my-1 border-t border-[var(--color-line)]" />
            </>
          ) : null}

          <ul className="flex flex-col gap-0.5 p-0.5" role="group" aria-label={t('common.sortBy')}>
            {sort.options.map((opt) => {
              const active = opt.value === sort.value
              return (
                <li key={opt.value}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] px-2.5 py-2 text-start text-sm transition-colors',
                      'hover:bg-[var(--color-accent-soft)] focus-visible:bg-[var(--color-accent-soft)] focus-visible:outline-none',
                      active && 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]',
                    )}
                    onClick={() => {
                      sort.onChange(opt.value)
                      setOpen(false)
                    }}
                  >
                    <span className="min-w-0 truncate">{opt.label}</span>
                    {active ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

type FilterSelectProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
  className?: string
}

export function ToolbarFilterSelect({ id, label, value, onChange, options, className }: FilterSelectProps) {
  return (
    <div className={cn('ui-toolbar-filter', className)}>
      <span className="text-xs text-[var(--color-ink-muted)]">{label}</span>
      <Select
        id={id}
        aria-label={label}
        value={value}
        onChange={onChange}
        options={options}
        size="compact"
      />
    </div>
  )
}

type FilterInputProps = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  type?: 'text' | 'date' | 'number'
  className?: string
}

/** Text/date filter control — same chrome as ToolbarFilterSelect. */
export function ToolbarFilterInput({
  id,
  label,
  value,
  onChange,
  type = 'text',
  className,
}: FilterInputProps) {
  return (
    <label className={cn('ui-toolbar-filter', className)} htmlFor={id}>
      <span className="text-xs text-[var(--color-ink-muted)]">{label}</span>
      <input
        id={id}
        type={type}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        className="ui-toolbar-filter-input"
      />
    </label>
  )
}

type FilterToggleProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}

export function ToolbarFilterToggle({ checked, onChange, label }: FilterToggleProps) {
  return (
    <label className="ui-toolbar-filter-toggle inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-line-strong)] bg-[var(--color-surface-raised)] px-2.5 text-xs text-[var(--color-ink)]">
      <input
        type="checkbox"
        className="size-3.5 accent-[var(--color-accent)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}

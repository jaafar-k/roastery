import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Select } from '@/components/ui/select'
import { PAGE_SIZE_OPTIONS } from '@/types/paging'
import { cn } from '@/lib/utils'

export type PaginationControls = {
  page: number
  pageSize: number
  totalCount: number
  onPageChange: (page: number) => void
  onPageSizeChange?: (size: number) => void
}

type Props = PaginationControls & {
  className?: string
  /** Hide the "1–10 of n" text (e.g. when a parent already shows a count). */
  hideRange?: boolean
}

/** Compact pager for toolbars: range · "10 rows" · prev/next. */
export function Pagination({
  page,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
  className,
  hideRange = false,
}: Props) {
  const { t } = useTranslation()
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize) || 1)
  const safePage = Math.min(Math.max(1, page), totalPages)
  const from = totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1
  const to = Math.min(safePage * pageSize, totalCount)

  if (totalCount === 0 && !onPageSizeChange) return null

  return (
    <div
      data-pagination
      className={cn(
        'flex w-full shrink-0 items-center justify-end gap-1.5 text-xs text-[var(--color-ink-muted)]',
        className,
      )}
    >
      {!hideRange ? (
        <p className="me-auto tabular-nums">
          {t('common.paginationRange', { from, to, total: totalCount })}
        </p>
      ) : null}

      {onPageSizeChange ? (
        <Select
          aria-label={t('common.pageSize')}
          value={String(pageSize)}
          onChange={(v) => onPageSizeChange(Number(v))}
          options={PAGE_SIZE_OPTIONS.map((size) => ({
            value: String(size),
            label: t('common.pageSizeOption', { size }),
          }))}
          size="compact"
          fullWidth={false}
          align="end"
          className="min-w-[6.5rem]"
        />
      ) : null}

      <div className="inline-flex items-center gap-0.5">
        <button
          type="button"
          className="ui-toolbar-icon-btn disabled:opacity-40"
          disabled={safePage <= 1}
          aria-label={t('common.prevPage')}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft className="size-4 rtl:rotate-180" />
        </button>
        <span className="min-w-[3.25rem] text-center tabular-nums text-[var(--color-ink)]">
          {t('common.pageOf', { page: safePage, pages: totalPages })}
        </span>
        <button
          type="button"
          className="ui-toolbar-icon-btn disabled:opacity-40"
          disabled={safePage >= totalPages}
          aria-label={t('common.nextPage')}
          onClick={() => onPageChange(safePage + 1)}
        >
          <ChevronRight className="size-4 rtl:rotate-180" />
        </button>
      </div>
    </div>
  )
}

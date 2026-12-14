import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataHeaderRow, DataRow } from '@/components/ui/data-row'
import { Button } from '@/components/ui/button'
import {
  ListCard,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterSelect } from '@/components/ui/list-page-header'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { useRowSelection } from '@/hooks/use-row-selection'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'

export type RecycleBinType = 'product' | 'customer' | 'supplier' | 'recipe'

type RecycleBinItem = {
  id: string
  type: RecycleBinType
  name: string
  detail: string | null
  updatedAt: string
}

type BulkResult = { affected: number }

export function RecycleBinPage() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [type, setType] = useState<RecycleBinType>('product')
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [hardDeleteTarget, setHardDeleteTarget] = useState<RecycleBinItem | null>(null)
  const [bulkHardDeleteOpen, setBulkHardDeleteOpen] = useState(false)
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()

  useResetPageOnChange(resetPage, [query, type])

  const listQuery = useQuery({
    queryKey: ['recycle-bin', type, query, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({
        type,
        page: String(page),
        pageSize: String(pageSize),
      })
      if (query.trim()) params.set('q', query.trim())
      return api<PagedResult<RecycleBinItem>>(`/api/recycle-bin?${params}`)
    },
  })

  const items = listQuery.data?.items ?? []
  const rowIds = useMemo(() => items.map((i) => i.id), [items])
  const selection = useRowSelection(rowIds)

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['recycle-bin'] })
  }

  const restoreMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/recycle-bin/${type}/${id}/restore`, { method: 'POST' }),
    onSuccess: async () => {
      setError(null)
      selection.clear()
      await invalidate()
    },
    onError: (err: Error) => setError(err.message),
  })

  const hardDeleteMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/recycle-bin/${type}/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setHardDeleteTarget(null)
      setError(null)
      selection.clear()
      await invalidate()
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkRestoreMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<BulkResult>(`/api/recycle-bin/${type}/restore`, {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async () => {
      setError(null)
      selection.clear()
      await invalidate()
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkHardDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<BulkResult>(`/api/recycle-bin/${type}/hard-delete`, {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async () => {
      setBulkHardDeleteOpen(false)
      setError(null)
      selection.clear()
      await invalidate()
    },
    onError: (err: Error) => setError(err.message),
  })

  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar' : 'en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    [i18n.language],
  )

  const busy =
    restoreMutation.isPending ||
    hardDeleteMutation.isPending ||
    bulkRestoreMutation.isPending ||
    bulkHardDeleteMutation.isPending

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.recycleBin')}
        subtitle={t('recycleBin.subtitle')}
        search={{ value: query, onChange: setQuery }}
        filters={
          <ToolbarFilterSelect
            id="recycle-type"
            label={t('recycleBin.type')}
            value={type}
            onChange={(v) => setType(v as RecycleBinType)}
            options={[
              { value: 'product', label: t('recycleBin.types.product') },
              { value: 'customer', label: t('recycleBin.types.customer') },
              { value: 'supplier', label: t('recycleBin.types.supplier') },
              { value: 'recipe', label: t('recycleBin.types.recipe') },
            ]}
          />
        }
        filtersActive={type !== 'product'}
        pagination={{
          page,
          pageSize,
          totalCount: listQuery.data?.totalCount ?? 0,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      {error ? (
        <p className="mt-2 text-sm text-[var(--color-danger)]" role="alert">
          {error}
        </p>
      ) : null}

      {selection.selectedCount > 0 ? (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2.5 shadow-[var(--shadow-soft)]">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium">
              {t('common.selectedCount', { count: selection.selectedCount })}
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-[var(--color-ink-muted)] underline-offset-2 hover:underline"
              onClick={selection.clear}
            >
              <X className="size-3.5" />
              {t('common.clearSelection')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => bulkRestoreMutation.mutate(selection.selectedIds)}
            >
              <RotateCcw className="size-4" />
              {t('recycleBin.restoreSelected')}
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={busy}
              onClick={() => setBulkHardDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              {t('recycleBin.deleteSelected')}
            </Button>
          </div>
        </div>
      ) : null}

      {listQuery.isLoading ? (
        <ListEmpty>{t('common.loading')}</ListEmpty>
      ) : items.length === 0 ? (
        <ListEmpty>{t('recycleBin.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {items.map((item) => (
            <ListCard
              key={item.id}
              selectable
              selected={selection.isSelected(item.id)}
              selectionActive={selection.selectedCount > 0}
              onSelectChange={() => selection.toggle(item.id)}
              onOpen={() => selection.toggle(item.id)}
              title={item.name}
              subtitle={item.detail ?? dateFmt.format(new Date(item.updatedAt))}
            >
              <div className="flex w-full flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => restoreMutation.mutate(item.id)}
                >
                  <RotateCcw className="size-3.5" />
                  {t('recycleBin.restore')}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={busy}
                  onClick={() => setHardDeleteTarget(item)}
                >
                  <Trash2 className="size-3.5" />
                  {t('recycleBin.hardDelete')}
                </Button>
              </div>
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <DataHeaderRow
              selectable
              allSelected={selection.allSelected}
              someSelected={selection.someSelected}
              onToggleAll={selection.toggleAll}
            >
              <th className="px-3 font-medium">{t('common.name')}</th>
              <th className="px-3 font-medium">{t('recycleBin.detail')}</th>
              <th className="px-3 font-medium">{t('recycleBin.deletedAt')}</th>
              <th className="w-44 px-2 py-2 font-medium text-end">{t('common.actions')}</th>
            </DataHeaderRow>
          </thead>
          <tbody>
            {listQuery.isLoading ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={5}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={5}>
                  {t('recycleBin.empty')}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <DataRow
                  key={item.id}
                  selectable
                  selected={selection.isSelected(item.id)}
                  onSelectChange={() => selection.toggle(item.id)}
                  onOpen={() => selection.toggle(item.id)}
                >
                  <td className="px-3 py-1.5 font-medium">{item.name}</td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">{item.detail ?? '—'}</td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">
                    {dateFmt.format(new Date(item.updatedAt))}
                  </td>
                  <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => restoreMutation.mutate(item.id)}
                      >
                        <RotateCcw className="size-3.5" />
                        {t('recycleBin.restore')}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={busy}
                        onClick={() => setHardDeleteTarget(item)}
                      >
                        <Trash2 className="size-3.5" />
                        {t('recycleBin.hardDelete')}
                      </Button>
                    </div>
                  </td>
                </DataRow>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>

      <ConfirmDialog
        open={Boolean(hardDeleteTarget)}
        title={t('recycleBin.confirmHardDelete', { name: hardDeleteTarget?.name ?? '' })}
        description={t('recycleBin.confirmHardDeleteBody')}
        confirmLabel={t('recycleBin.hardDelete')}
        busy={hardDeleteMutation.isPending}
        onConfirm={() => {
          if (hardDeleteTarget) hardDeleteMutation.mutate(hardDeleteTarget.id)
        }}
        onCancel={() => setHardDeleteTarget(null)}
      />

      <ConfirmDialog
        open={bulkHardDeleteOpen}
        title={t('recycleBin.confirmBulkHardDelete', { count: selection.selectedCount })}
        description={t('recycleBin.confirmHardDeleteBody')}
        confirmLabel={t('recycleBin.hardDelete')}
        busy={bulkHardDeleteMutation.isPending}
        onConfirm={() => bulkHardDeleteMutation.mutate(selection.selectedIds)}
        onCancel={() => setBulkHardDeleteOpen(false)}
      />
    </div>
  )
}

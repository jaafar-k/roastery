import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataHeaderRow, DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterSelect } from '@/components/ui/list-page-header'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { SelectionToolbar } from '@/components/ui/selection-toolbar'
import type { SortDir } from '@/hooks/use-list-controls'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { useRowSelection } from '@/hooks/use-row-selection'
import { Money } from '@/components/ui/money'
import { api } from '@/lib/api'
import type { Product, ProductCategory } from '@/types/products'
import type { PagedResult } from '@/types/paging'
import { ProductFormFields } from './ProductFormFields'
import {
  emptyProductForm,
  productFormToBody,
  productToForm,
  type ProductForm,
} from './product-form'

type ProductSort = 'name' | 'sku' | 'stock' | 'sell'

export function ProductsPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState('')
  const [sort, setSort] = useState<ProductSort>('name')
  const [dir, setDir] = useState<SortDir>('asc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()
  const money = useMoneySettingsValue()
  const [quickForm, setQuickForm] = useState<ProductForm>(emptyProductForm)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<ProductForm>(emptyProductForm)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useResetPageOnChange(resetPage, [query, kindFilter])

  const productsQuery = useQuery({
    queryKey: ['products', query, kindFilter, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      })
      if (query.trim()) params.set('q', query.trim())
      if (kindFilter) params.set('kind', kindFilter)
      return api<PagedResult<Product>>(`/api/products?${params}`)
    },
  })

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<ProductCategory[]>('/api/categories'),
  })

  const detailQuery = useQuery({
    queryKey: ['product', selectedId],
    queryFn: () => api<Product>(`/api/products/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  useEffect(() => {
    if (detailQuery.data) setEditForm(productToForm(detailQuery.data))
  }, [detailQuery.data])

  const products = useMemo(() => {
    const rows = productsQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessor = {
      name: (p: Product) => p.name,
      sku: (p: Product) => p.sku,
      stock: (p: Product) => p.quantityOnHandDisplay,
      sell: (p: Product) => p.sellingPrice,
    }[sort]
    return [...rows].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [productsQuery.data?.items, sort, dir])

  const rowIds = useMemo(() => products.map((p) => p.id), [products])
  const selection = useRowSelection(rowIds)
  const categories = useMemo(
    () => (categoriesQuery.data ?? []).filter((c) => c.isActive),
    [categoriesQuery.data],
  )

  const quickCreateMutation = useMutation({
    mutationFn: () =>
      api<Product>('/api/products', { method: 'POST', body: productFormToBody(quickForm, money) }),
    onSuccess: async () => {
      setQuickForm(emptyProductForm)
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api<Product>(`/api/products/${selectedId}`, {
        method: 'PUT',
        body: productFormToBody(editForm, money, detailQuery.data?.isActive ?? true),
      }),
    onSuccess: async () => {
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['product', selectedId] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/products/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null)
      if (selectedId === deleteTarget?.id) setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ deactivated: number }>('/api/products/bulk-deactivate', {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async (_data, ids) => {
      setBulkDeleteOpen(false)
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
      selection.clear()
      await queryClient.invalidateQueries({ queryKey: ['products'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  function onQuickCreate(e: FormEvent, close: () => void) {
    e.preventDefault()
    quickCreateMutation.mutate(undefined, {
      onSuccess: () => close(),
    })
  }

  function onUpdate(e: FormEvent) {
    e.preventDefault()
    updateMutation.mutate()
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.products')}
        subtitle={t('products.subtitle')}
        actions={
          <QuickAddPopover fullFormTo="/products/new" fullFormLabel={t('products.new')}>
            {({ close }) => (
              <form onSubmit={(e) => onQuickCreate(e, close)} className="space-y-3">
                <ProductFormFields
                  form={quickForm}
                  setForm={setQuickForm}
                  idPrefix="quick"
                  categories={categories}
                  mode="quick"
                />
                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={quickCreateMutation.isPending}>
                    {t('common.save')}
                  </Button>
                  {error ? <span className="text-xs text-[var(--color-danger)]">{error}</span> : null}
                </div>
              </form>
            )}
          </QuickAddPopover>
        }
        search={{ value: query, onChange: setQuery }}
        filters={
          <ToolbarFilterSelect
            id="product-kind"
            label={t('products.kind')}
            value={kindFilter}
            onChange={setKindFilter}
            options={[
              { value: '', label: t('common.filterAll') },
              { value: 'raw_material', label: t('products.kinds.raw_material') },
              { value: 'finished', label: t('products.kinds.finished') },
              { value: 'merchandise', label: t('products.kinds.merchandise') },
            ]}
          />
        }
        filtersActive={Boolean(kindFilter)}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as ProductSort),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'name', label: t('common.sortName') },
            { value: 'sku', label: t('common.sortSku') },
            { value: 'stock', label: t('common.sortStock') },
            { value: 'sell', label: t('products.sell') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: productsQuery.data?.totalCount ?? 0,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      <SelectionToolbar
        count={selection.selectedCount}
        onClear={selection.clear}
        onDelete={() => setBulkDeleteOpen(true)}
        busy={bulkDeleteMutation.isPending}
      />

      {productsQuery.isLoading ? (
        <ListEmpty>{t('common.loading')}</ListEmpty>
      ) : products.length === 0 ? (
        <ListEmpty>{t('products.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {products.map((p) => (
            <ListCard
              key={p.id}
              selectable
              selected={selection.isSelected(p.id)}
              selectionActive={selection.selectedCount > 0}
              onSelectChange={() => selection.toggle(p.id)}
              onOpen={() => {
                setError(null)
                setSelectedId(p.id)
              }}
              onDelete={() => setDeleteTarget(p)}
              title={p.name}
              subtitle={`${p.sku} · ${t(`products.kinds.${p.kind}`)}`}
              trailing={<Money usd={p.sellingPrice} />}
            >
              <ListCardMeta
                label={t('products.stock')}
                value={`${p.quantityOnHandDisplay} ${p.displayUnit}`}
              />
              <ListCardMeta label={t('products.cost')} value={p.weightedAvgCost.toFixed(4)} />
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
              showActions
            >
              <th className="px-3 font-medium">{t('products.sku')}</th>
              <th className="px-3 font-medium">{t('common.name')}</th>
              <th className="px-3 font-medium">{t('products.kind')}</th>
              <th className="px-3 font-medium">{t('products.stock')}</th>
              <th className="px-3 font-medium">{t('products.sell')}</th>
              <th className="px-3 font-medium">{t('products.cost')}</th>
            </DataHeaderRow>
          </thead>
          <tbody>
            {productsQuery.isLoading ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={8}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={8}>
                  {t('products.empty')}
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <DataRow
                  key={p.id}
                  selectable
                  selected={selection.isSelected(p.id)}
                  onSelectChange={() => selection.toggle(p.id)}
                  onOpen={() => {
                    setError(null)
                    setSelectedId(p.id)
                  }}
                  onDelete={() => setDeleteTarget(p)}
                >
                  <td className="px-3 py-1.5 font-mono text-xs">{p.sku}</td>
                  <td className="px-3 py-1.5 font-medium">{p.name}</td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">{t(`products.kinds.${p.kind}`)}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {p.quantityOnHandDisplay} {p.displayUnit}
                  </td>
                  <td className="px-3 py-1.5 text-xs">
                    <Money usd={p.sellingPrice} />
                  </td>
                  <td className="px-3 py-1.5 font-mono text-xs">{p.weightedAvgCost.toFixed(4)}</td>
                </DataRow>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>

      <Drawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.name ?? t('common.details')}
        onClose={() => setSelectedId(null)}
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" form="product-edit-form" disabled={updateMutation.isPending || detailQuery.isLoading}>
              {t('common.save')}
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => detailQuery.data && setDeleteTarget(detailQuery.data)}
            >
              {t('common.delete')}
            </Button>
            {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
          </div>
        }
      >
        {detailQuery.isLoading ? (
          <p className="text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</p>
        ) : (
          <form id="product-edit-form" onSubmit={onUpdate} className="space-y-4">
            <ProductFormFields
              form={editForm}
              setForm={setEditForm}
              idPrefix="edit"
              categories={categories}
            />
            {detailQuery.data ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                {t('products.stock')}: {detailQuery.data.quantityOnHandDisplay} {detailQuery.data.displayUnit} · WAC{' '}
                {detailQuery.data.weightedAvgCost.toFixed(4)}
              </p>
            ) : null}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('common.confirmDelete', { name: deleteTarget?.name ?? '' })}
        description={t('common.confirmDeleteBody')}
        busy={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        title={t('common.confirmBulkDelete', { count: selection.selectedCount })}
        description={t('common.confirmBulkDeleteBody')}
        busy={bulkDeleteMutation.isPending}
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={() => bulkDeleteMutation.mutate(selection.selectedIds)}
      />
    </div>
  )
}

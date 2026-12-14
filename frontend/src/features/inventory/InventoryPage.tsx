import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SlidersHorizontal } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterToggle } from '@/components/ui/list-page-header'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'
import type { InventoryLevel, Product } from '@/types/products'

export function InventoryPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [lowOnly, setLowOnly] = useState(() => searchParams.get('low') === '1')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('')
  const [movementType, setMovementType] = useState('opening')
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'name' | 'sku' | 'stock' | 'value'>('name')
  const [dir, setDir] = useState<SortDir>('asc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()

  useResetPageOnChange(resetPage, [search, lowOnly])

  const levelsQuery = useQuery({
    queryKey: ['inventory-levels', lowOnly, search, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({
        lowStockOnly: String(lowOnly),
        page: String(page),
        pageSize: String(pageSize),
      })
      if (search.trim()) params.set('q', search.trim())
      return api<PagedResult<InventoryLevel>>(`/api/inventory/levels?${params}`)
    },
  })

  const productsQuery = useQuery({
    queryKey: ['products-for-adjust'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200&activeOnly=true'),
  })

  // Client-side sort applies to the current page only
  const rows = useMemo(() => {
    const items = levelsQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessors = {
      name: (r: InventoryLevel) => r.name,
      sku: (r: InventoryLevel) => r.sku,
      stock: (r: InventoryLevel) => r.quantityOnHandDisplay,
      value: (r: InventoryLevel) => r.inventoryValue,
    }
    const accessor = accessors[sort]
    return [...items].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [levelsQuery.data?.items, sort, dir])

  const adjustMutation = useMutation({
    mutationFn: () =>
      api('/api/inventory/adjustments', {
        method: 'POST',
        body: {
          productId,
          quantityDeltaDisplay: Number(qty),
          unitCost: null,
          movementType,
          notes: null,
        },
      }),
    onSuccess: async () => {
      setQty('')
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory-levels'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-movements'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  function onQuickAdjust(e: FormEvent, close: () => void) {
    e.preventDefault()
    adjustMutation.mutate(undefined, { onSuccess: () => close() })
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.inventory')}
        subtitle={t('inventory.subtitle')}
        actions={
          <QuickAddPopover
            icon={SlidersHorizontal}
            label={t('inventory.quickAdjust')}
            fullFormTo="/inventory/adjust"
            fullFormLabel={t('inventory.adjustTitle')}
          >
            {({ close }) => (
              <form onSubmit={(e) => onQuickAdjust(e, close)} className="space-y-3">
                <div>
                  <Label htmlFor="product">{t('inventory.product')}</Label>
                  <Select
                    id="product"
                    required
                    value={productId}
                    onChange={setProductId}
                    options={[
                      { value: '', label: t('common.select') },
                      ...(productsQuery.data?.items ?? []).map((p) => ({
                        value: p.id,
                        label: `${p.sku} — ${p.name}`,
                      })),
                    ]}
                  />
                </div>
                <div>
                  <Label htmlFor="type">{t('inventory.type')}</Label>
                  <Select
                    id="type"
                    value={movementType}
                    onChange={setMovementType}
                    options={[
                      { value: 'opening', label: t('inventory.types.opening') },
                      { value: 'adjustment', label: t('inventory.types.adjustment') },
                      { value: 'waste', label: t('inventory.types.waste') },
                    ]}
                  />
                </div>
                <div>
                  <Label htmlFor="qty">{t('inventory.qty')}</Label>
                  <Input id="qty" required value={qty} onChange={(e) => setQty(e.target.value)} />
                </div>
                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={adjustMutation.isPending}>
                    {t('inventory.post')}
                  </Button>
                  {error ? <span className="text-xs text-[var(--color-danger)]">{error}</span> : null}
                </div>
              </form>
            )}
          </QuickAddPopover>
        }
        search={{ value: search, onChange: setSearch }}
        filters={
          <ToolbarFilterToggle
            checked={lowOnly}
            onChange={setLowOnly}
            label={t('inventory.lowStockOnly')}
          />
        }
        filtersActive={lowOnly}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as 'name' | 'sku' | 'stock' | 'value'),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'name', label: t('common.sortName') },
            { value: 'sku', label: t('common.sortSku') },
            { value: 'stock', label: t('common.sortStock') },
            { value: 'value', label: t('common.sortValue') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: levelsQuery.data?.totalCount ?? 0,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      {levelsQuery.isLoading ? (
        <ListEmpty>{t('common.loading')}</ListEmpty>
      ) : rows.length === 0 ? (
        <ListEmpty>{t('inventory.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((row) => (
            <ListCard
              key={row.productId}
              title={row.name}
              subtitle={row.sku}
              trailing={`${row.quantityOnHandDisplay} ${row.displayUnit}`}
              className={row.isLowStock ? 'border-[var(--color-danger)]/35 bg-[var(--color-accent-soft)]/40' : undefined}
            >
              <ListCardMeta
                label={t('inventory.min')}
                value={`${row.minStockDisplay} ${row.displayUnit}`}
              />
              <ListCardMeta label={t('inventory.wac')} value={row.weightedAvgCost.toFixed(4)} />
              <ListCardMeta label={t('inventory.value')} value={row.inventoryValue.toFixed(2)} />
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <tr>
              <th className="px-3 font-medium">{t('products.sku')}</th>
              <th className="px-3 font-medium">{t('common.name')}</th>
              <th className="px-3 font-medium">{t('inventory.onHand')}</th>
              <th className="px-3 font-medium">{t('inventory.min')}</th>
              <th className="px-3 font-medium">{t('inventory.wac')}</th>
              <th className="px-3 font-medium">{t('inventory.value')}</th>
            </tr>
          </thead>
          <tbody>
            {levelsQuery.isLoading ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('inventory.empty')}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.productId}
                  className={`border-b border-[var(--color-line)] last:border-0 ${row.isLowStock ? 'bg-[var(--color-accent-soft)]/40' : ''}`}
                >
                  <td className="px-3 py-1.5 font-mono text-xs">{row.sku}</td>
                  <td className="px-3 py-1.5">{row.name}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {row.quantityOnHandDisplay} {row.displayUnit}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {row.minStockDisplay} {row.displayUnit}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-xs">{row.weightedAvgCost.toFixed(4)}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{row.inventoryValue.toFixed(2)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>
    </div>
  )
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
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
import { ListPageHeader } from '@/components/ui/list-page-header'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { formatDateTime, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'
import type { Product } from '@/types/products'

type Supplier = { id: string; name: string }
type Purchase = {
  id: string
  supplierName: string
  invoiceNumber: string | null
  total: number
  amountPaid: number
  balanceDue: number
  purchasedAt: string
  status: string
  items?: Array<{
    productSku: string
    productName: string
    quantityDisplay: number
    displayUnit: string
    unitCost: number
    lineTotal: number
  }>
}

export function PurchasesPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const queryClient = useQueryClient()
  const [supplierId, setSupplierId] = useState('')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [unitCost, setUnitCost] = useState('0')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'date' | 'supplier' | 'total' | 'due'>('date')
  const [dir, setDir] = useState<SortDir>('desc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()

  useResetPageOnChange(resetPage, [search])

  const purchasesQuery = useQuery({
    queryKey: ['purchases', search, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (search.trim()) params.set('q', search.trim())
      return api<PagedResult<Purchase>>(`/api/purchases?${params}`)
    },
  })
  const detailQuery = useQuery({
    queryKey: ['purchase', selectedId],
    queryFn: () => api<Purchase>(`/api/purchases/${selectedId}`),
    enabled: Boolean(selectedId),
  })
  const suppliersQuery = useQuery({
    queryKey: ['suppliers-active'],
    queryFn: () => api<PagedResult<Supplier>>('/api/suppliers?activeOnly=true&pageSize=200'),
  })
  const productsQuery = useQuery({
    queryKey: ['products-purchase'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200'),
  })

  const receiveMutation = useMutation({
    mutationFn: () =>
      api<Purchase>('/api/purchases', {
        method: 'POST',
        body: {
          supplierId,
          invoiceNumber: null,
          notes: null,
          idempotencyKey: crypto.randomUUID(),
          amountPaid: 0,
          items: [{ productId, quantityDisplay: Number(qty), unitCost: Number(unitCost) }],
        },
      }),
    onSuccess: async () => {
      setError(null)
      setQty('1')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['purchases'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-levels'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['till-current'] }),
        queryClient.invalidateQueries({ queryKey: ['money-calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['money-day'] }),
        queryClient.invalidateQueries({ queryKey: ['money-summary'] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  // Client-side sort applies to the current page only
  const rows = useMemo(() => {
    const items = purchasesQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessors = {
      date: (p: Purchase) => p.purchasedAt,
      supplier: (p: Purchase) => p.supplierName,
      total: (p: Purchase) => p.total,
      due: (p: Purchase) => p.balanceDue,
    }
    const accessor = accessors[sort]
    return [...items].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [purchasesQuery.data?.items, sort, dir])

  function onQuickReceive(e: FormEvent, close: () => void) {
    e.preventDefault()
    receiveMutation.mutate(undefined, { onSuccess: () => close() })
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.purchases')}
        subtitle={t('purchases.subtitle')}
        actions={
          <QuickAddPopover
            label={t('purchases.quickReceive')}
            fullFormTo="/purchases/new"
            fullFormLabel={t('purchases.createTitle')}
          >
            {({ close }) => (
              <form onSubmit={(e) => onQuickReceive(e, close)} className="space-y-3">
                <div>
                  <Label htmlFor="supplier">{t('purchases.supplier')}</Label>
                  <Select
                    id="supplier"
                    required
                    value={supplierId}
                    onChange={setSupplierId}
                    options={[
                      { value: '', label: t('common.select') },
                      ...(suppliersQuery.data?.items ?? []).map((s) => ({
                        value: s.id,
                        label: s.name,
                      })),
                    ]}
                  />
                </div>
                <div>
                  <Label htmlFor="product">{t('purchases.product')}</Label>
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
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="qty">{t('common.quantity')}</Label>
                    <Input id="qty" required value={qty} onChange={(e) => setQty(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="cost">{t('purchases.unitCost')}</Label>
                    <Input id="cost" required value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" disabled={receiveMutation.isPending}>
                    {t('purchases.receive')}
                  </Button>
                  {error ? <span className="text-xs text-[var(--color-danger)]">{error}</span> : null}
                </div>
              </form>
            )}
          </QuickAddPopover>
        }
        search={{ value: search, onChange: setSearch }}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as 'date' | 'supplier' | 'total' | 'due'),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'date', label: t('common.sortDate') },
            { value: 'supplier', label: t('purchases.supplier') },
            { value: 'total', label: t('common.sortTotal') },
            { value: 'due', label: t('purchases.due') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: purchasesQuery.data?.totalCount ?? 0,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      {rows.length === 0 ? (
        <ListEmpty>{t('purchases.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((p) => (
            <ListCard
              key={p.id}
              onOpen={() => setSelectedId(p.id)}
              title={p.supplierName}
              subtitle={`${formatDateTime(p.purchasedAt, locale)}${p.invoiceNumber ? ` · ${p.invoiceNumber}` : ''}`}
              trailing={p.total.toFixed(2)}
            >
              <ListCardMeta label={t('purchases.paid')} value={p.amountPaid.toFixed(2)} />
              <ListCardMeta label={t('purchases.due')} value={p.balanceDue.toFixed(2)} />
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <tr>
              <th className="px-3 font-medium">{t('common.date')}</th>
              <th className="px-3 font-medium">{t('purchases.supplier')}</th>
              <th className="px-3 font-medium">{t('purchases.invoice')}</th>
              <th className="px-3 font-medium">{t('common.total')}</th>
              <th className="px-3 font-medium">{t('purchases.paid')}</th>
              <th className="px-3 font-medium">{t('purchases.due')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('purchases.empty')}
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <DataRow key={p.id} onOpen={() => setSelectedId(p.id)}>
                  <td className="px-3 py-1.5 font-mono text-xs">{formatDateTime(p.purchasedAt, locale)}</td>
                  <td className="px-3 py-1.5">{p.supplierName}</td>
                  <td className="px-3 py-1.5">{p.invoiceNumber ?? '—'}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{p.total.toFixed(2)}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{p.amountPaid.toFixed(2)}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{p.balanceDue.toFixed(2)}</td>
                </DataRow>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>

      <Drawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.invoiceNumber || t('common.details')}
        onClose={() => setSelectedId(null)}
      >
        {detailQuery.isLoading || !detailQuery.data ? (
          <p className="text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid gap-1">
              <div>
                <span className="text-[var(--color-ink-muted)]">{t('purchases.supplier')}: </span>
                {detailQuery.data.supplierName}
              </div>
              <div>
                <span className="text-[var(--color-ink-muted)]">{t('common.date')}: </span>
                {formatDateTime(detailQuery.data.purchasedAt, locale)}
              </div>
              <div>
                <span className="text-[var(--color-ink-muted)]">{t('common.status')}: </span>
                {detailQuery.data.status}
              </div>
            </div>
            <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)]">
              {(detailQuery.data.items ?? []).map((item, idx) => (
                <li key={idx} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div>
                    <div className="font-medium">{item.productName}</div>
                    <div className="font-mono text-xs text-[var(--color-ink-muted)]">{item.productSku}</div>
                  </div>
                  <div className="text-end font-mono text-xs">
                    {item.quantityDisplay} {item.displayUnit} × {item.unitCost.toFixed(2)}
                    <div className="font-medium">{item.lineTotal.toFixed(2)}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-1 font-mono text-xs">
              <div className="flex justify-between">
                <span>{t('common.total')}</span>
                <span>{detailQuery.data.total.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>{t('purchases.paid')}</span>
                <span>{detailQuery.data.amountPaid.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>{t('purchases.due')}</span>
                <span>{detailQuery.data.balanceDue.toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  )
}

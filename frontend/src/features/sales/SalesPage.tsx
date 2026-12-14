import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
import { Money } from '@/components/ui/money'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterSelect } from '@/components/ui/list-page-header'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { formatDateTime, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'
import type { Sale } from '@/types/sales'
import { PaymentStatusBadge } from './PaymentStatusBadge'

type CustomerOption = { id: string; name: string }
type SaleSort = 'date' | 'customer' | 'total' | 'due'

export function SalesPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const [search, setSearch] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [paymentStatus, setPaymentStatus] = useState('')
  const [sort, setSort] = useState<SaleSort>('date')
  const [dir, setDir] = useState<SortDir>('desc')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()

  useResetPageOnChange(resetPage, [search, customerId, paymentStatus])

  const salesQuery = useQuery({
    queryKey: ['sales', search, customerId, paymentStatus, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (search.trim()) params.set('q', search.trim())
      if (customerId) params.set('customerId', customerId)
      if (paymentStatus) params.set('paymentStatus', paymentStatus)
      return api<PagedResult<Sale>>(`/api/sales?${params}`)
    },
  })
  const detailQuery = useQuery({
    queryKey: ['sale', selectedId],
    queryFn: () => api<Sale>(`/api/sales/${selectedId}`),
    enabled: Boolean(selectedId),
  })
  const customersQuery = useQuery({
    queryKey: ['customers-options'],
    queryFn: () => api<PagedResult<CustomerOption>>('/api/customers?pageSize=200'),
  })

  // Client-side sort applies to the current page only
  const rows = useMemo(() => {
    const items = salesQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessors = {
      date: (s: Sale) => s.soldAt,
      customer: (s: Sale) => s.customerName ?? '',
      total: (s: Sale) => s.total,
      due: (s: Sale) => s.balanceDue,
    }
    const accessor = accessors[sort]
    return [...items].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [salesQuery.data?.items, sort, dir])

  const customerLabel = (s: Sale) => s.customerName ?? t('pos.walkIn')
  const sale = detailQuery.data

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.sales')}
        subtitle={t('sales.subtitle')}
        search={{ value: search, onChange: setSearch }}
        filters={
          <>
            <ToolbarFilterSelect
              id="sales-customer"
              label={t('nav.customers')}
              value={customerId}
              onChange={setCustomerId}
              options={[
                { value: '', label: t('common.filterAll') },
                ...(customersQuery.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <ToolbarFilterSelect
              id="sales-payment-status"
              label={t('sales.paymentStatus')}
              value={paymentStatus}
              onChange={setPaymentStatus}
              options={[
                { value: '', label: t('common.filterAll') },
                { value: 'paid', label: t('sales.status.paid') },
                { value: 'partial', label: t('sales.status.partial') },
                { value: 'unpaid', label: t('sales.status.unpaid') },
              ]}
            />
          </>
        }
        filtersActive={Boolean(customerId || paymentStatus)}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as SaleSort),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'date', label: t('common.sortDate') },
            { value: 'customer', label: t('pos.customer') },
            { value: 'total', label: t('common.sortTotal') },
            { value: 'due', label: t('sales.due') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: salesQuery.data?.totalCount ?? 0,
          onPageChange: setPage,
          onPageSizeChange: setPageSize,
        }}
      />

      {rows.length === 0 ? (
        <ListEmpty>{t('sales.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((s) => (
            <ListCard
              key={s.id}
              onOpen={() => setSelectedId(s.id)}
              title={customerLabel(s)}
              subtitle={formatDateTime(s.soldAt, locale)}
              trailing={<Money usd={s.total} />}
            >
              <ListCardMeta label={t('sales.paid')} value={<Money usd={s.amountPaid} />} />
              <ListCardMeta label={t('sales.due')} value={<Money usd={s.balanceDue} />} />
              <PaymentStatusBadge status={s.paymentStatus} />
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <tr>
              <th className="px-3 font-medium">{t('common.date')}</th>
              <th className="px-3 font-medium">{t('pos.customer')}</th>
              <th className="px-3 font-medium">{t('common.total')}</th>
              <th className="px-3 font-medium">{t('sales.paid')}</th>
              <th className="px-3 font-medium">{t('sales.due')}</th>
              <th className="px-3 font-medium">{t('common.status')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('sales.empty')}
                </td>
              </tr>
            ) : (
              rows.map((s) => (
                <DataRow key={s.id} onOpen={() => setSelectedId(s.id)}>
                  <td className="px-3 py-1.5 font-mono text-xs">{formatDateTime(s.soldAt, locale)}</td>
                  <td className="px-3 py-1.5">{customerLabel(s)}</td>
                  <td className="px-3 py-1.5 text-xs">
                    <Money usd={s.total} />
                  </td>
                  <td className="px-3 py-1.5 text-xs">
                    <Money usd={s.amountPaid} />
                  </td>
                  <td className="px-3 py-1.5 text-xs">
                    <Money usd={s.balanceDue} />
                  </td>
                  <td className="px-3 py-1.5">
                    <PaymentStatusBadge status={s.paymentStatus} />
                  </td>
                </DataRow>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>

      <Drawer open={Boolean(selectedId)} title={t('sales.detailTitle')} onClose={() => setSelectedId(null)}>
        {detailQuery.isLoading || !sale ? (
          <p className="text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid gap-1">
              <div>
                <span className="text-[var(--color-ink-muted)]">{t('pos.customer')}: </span>
                {customerLabel(sale)}
              </div>
              <div>
                <span className="text-[var(--color-ink-muted)]">{t('common.date')}: </span>
                {formatDateTime(sale.soldAt, locale)}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[var(--color-ink-muted)]">{t('sales.paymentStatus')}: </span>
                <PaymentStatusBadge status={sale.paymentStatus} />
              </div>
              {sale.notes ? (
                <div>
                  <span className="text-[var(--color-ink-muted)]">{t('common.notes')}: </span>
                  {sale.notes}
                </div>
              ) : null}
            </div>

            <section className="space-y-1.5">
              <h3 className="text-xs font-medium text-[var(--color-ink-muted)]">{t('sales.items')}</h3>
              <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)]">
                {sale.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
                    <div>
                      <div className="font-medium">{item.productName}</div>
                      <div className="font-mono text-xs text-[var(--color-ink-muted)]">{item.productSku}</div>
                    </div>
                    <div className="text-end font-mono text-xs">
                      {item.quantityDisplay} {item.displayUnit} × {item.unitPrice.toFixed(2)}
                      <div className="font-medium">{item.lineTotal.toFixed(2)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between gap-3">
                <span>{t('common.subtotal')}</span>
                <Money usd={sale.subtotal} />
              </div>
              {sale.discountAmount > 0 ? (
                <div className="flex justify-between gap-3">
                  <span>{t('pos.discount')}</span>
                  <span>
                    -<Money usd={sale.discountAmount} />
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <span>{t('common.total')}</span>
                <Money usd={sale.total} />
              </div>
              <div className="flex justify-between gap-3">
                <span>{t('sales.paid')}</span>
                <Money usd={sale.amountPaid} />
              </div>
              <div
                className={
                  sale.balanceDue > 0
                    ? 'flex justify-between gap-3 font-semibold text-[var(--color-danger)]'
                    : 'flex justify-between gap-3 font-semibold'
                }
              >
                <span>{t('sales.due')}</span>
                <Money usd={sale.balanceDue} />
              </div>
            </div>

            <section className="space-y-1.5">
              <h3 className="text-xs font-medium text-[var(--color-ink-muted)]">{t('sales.payments')}</h3>
              {sale.payments.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-muted)]">{t('sales.noPayments')}</p>
              ) : (
                <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)]">
                  {sale.payments.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div>
                        <div className="font-medium">
                          {t(`sales.methods.${p.method}`, { defaultValue: p.method })}
                        </div>
                        <div className="text-xs text-[var(--color-ink-muted)]">
                          {formatDateTime(p.paidAt, locale)}
                        </div>
                      </div>
                      <Money usd={p.amount} className="text-xs" />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </Drawer>
    </div>
  )
}

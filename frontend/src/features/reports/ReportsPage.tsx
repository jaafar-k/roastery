import { useQuery } from '@tanstack/react-query'
import { FileDown, FileSpreadsheet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageAction } from '@/components/ui/page-action'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import {
  ListPageHeader,
  ToolbarFilterInput,
  ToolbarFilterSelect,
} from '@/components/ui/list-page-header'
import { formatDateTime, formatMoney, formatNumber, isRtlLocale, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import { exportCsv } from '@/lib/exportCsv'
import { exportPdfTable } from '@/lib/exportPdf'
import type { PagedResult } from '@/types/paging'
import type { InventoryLevel } from '@/types/products'

type ReportKind = 'sales' | 'inventory' | 'lowStock' | 'customerBalances' | 'supplierBalances'

type SaleRow = {
  id: string
  customerName: string | null
  status: string
  total: number
  soldAt: string
}

type Party = { id: string; name: string; balance: number }

function todayInputValue() {
  return new Date().toISOString().slice(0, 10)
}

function daysAgoInputValue(days: number) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString().slice(0, 10)
}

export function ReportsPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const dir = isRtlLocale(locale) ? 'rtl' : 'ltr'

  const [kind, setKind] = useState<ReportKind>('sales')
  const [from, setFrom] = useState(daysAgoInputValue(30))
  const [to, setTo] = useState(todayInputValue())

  const salesQuery = useQuery({
    queryKey: ['reports-sales'],
    queryFn: () => api<PagedResult<SaleRow>>('/api/sales?pageSize=200'),
    enabled: kind === 'sales',
  })

  const inventoryQuery = useQuery({
    queryKey: ['reports-inventory', kind === 'lowStock'],
    queryFn: () =>
      api<PagedResult<InventoryLevel>>(
          `/api/inventory/levels?lowStockOnly=${kind === 'lowStock'}&pageSize=200`,
        ),
    enabled: kind === 'inventory' || kind === 'lowStock',
  })

  const customersQuery = useQuery({
    queryKey: ['reports-customers'],
    queryFn: () => api<PagedResult<Party>>('/api/customers?pageSize=200'),
    enabled: kind === 'customerBalances',
  })

  const suppliersQuery = useQuery({
    queryKey: ['reports-suppliers'],
    queryFn: () => api<PagedResult<Party>>('/api/suppliers?activeOnly=false&pageSize=200'),
    enabled: kind === 'supplierBalances',
  })

  const fromDate = useMemo(() => new Date(`${from}T00:00:00`), [from])
  const toDate = useMemo(() => new Date(`${to}T23:59:59.999`), [to])

  const table = useMemo(() => {
    if (kind === 'sales') {
      const rows = (salesQuery.data?.items ?? []).filter((s) => {
        const sold = new Date(s.soldAt)
        return sold >= fromDate && sold <= toDate
      })
      return {
        headers: [
          t('reports.columns.soldAt'),
          t('reports.columns.customer'),
          t('reports.columns.status'),
          t('reports.columns.total'),
        ],
        rows: rows.map((s) => [
          formatDateTime(s.soldAt, locale),
          s.customerName ?? t('pos.walkIn'),
          s.status,
          formatMoney(s.total, locale),
        ]),
        raw: rows.map((s) => [
          s.soldAt,
          s.customerName ?? '',
          s.status,
          s.total,
        ]),
        loading: salesQuery.isLoading,
      }
    }

    if (kind === 'inventory' || kind === 'lowStock') {
      const rows = inventoryQuery.data?.items ?? []
      return {
        headers: [
          t('reports.columns.sku'),
          t('reports.columns.product'),
          t('reports.columns.onHand'),
          t('reports.columns.min'),
          t('reports.columns.value'),
        ],
        rows: rows.map((r) => [
          r.sku,
          r.name,
          `${formatNumber(r.quantityOnHandDisplay, locale)} ${r.displayUnit}`,
          `${formatNumber(r.minStockDisplay, locale)} ${r.displayUnit}`,
          formatMoney(r.inventoryValue, locale),
        ]),
        raw: rows.map((r) => [
          r.sku,
          r.name,
          r.quantityOnHandDisplay,
          r.minStockDisplay,
          r.inventoryValue,
        ]),
        loading: inventoryQuery.isLoading,
      }
    }

    if (kind === 'customerBalances') {
      const rows = customersQuery.data?.items ?? []
      return {
        headers: [t('common.name'), t('reports.columns.balance')],
        rows: rows.map((c) => [c.name, formatMoney(c.balance, locale)]),
        raw: rows.map((c) => [c.name, c.balance]),
        loading: customersQuery.isLoading,
      }
    }

    const rows = suppliersQuery.data?.items ?? []
    return {
      headers: [t('common.name'), t('reports.columns.balance')],
      rows: rows.map((s) => [s.name, formatMoney(s.balance, locale)]),
      raw: rows.map((s) => [s.name, s.balance]),
      loading: suppliersQuery.isLoading,
    }
  }, [
    kind,
    salesQuery.data,
    salesQuery.isLoading,
    inventoryQuery.data,
    inventoryQuery.isLoading,
    customersQuery.data,
    customersQuery.isLoading,
    suppliersQuery.data,
    suppliersQuery.isLoading,
    fromDate,
    toDate,
    locale,
    t,
  ])

  const title = t(`reports.${kind}`)
  const exportedAt = formatDateTime(new Date(), locale)
  const meta = t('reports.exportedAt', { date: exportedAt })
  const dateRange =
    kind === 'sales' ? `${t('common.from')} ${from} — ${t('common.to')} ${to}` : undefined

  function onExportCsv() {
    exportCsv(
      `roastery-${kind}-${locale}`,
      table.headers,
      table.raw as Array<Array<string | number>>,
    )
  }

  function onExportPdf() {
    exportPdfTable({
      title,
      subtitle: dateRange ?? t('reports.preparedFor'),
      meta,
      dir,
      lang: locale,
      headers: table.headers,
      rows: table.rows,
      emptyLabel: t('reports.empty'),
    })
  }

  return (
    <div className="ui-scroll-page">
      <ListPageHeader
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        actions={
          <>
            <PageAction
              icon={FileSpreadsheet}
              label={t('common.exportCsv')}
              onClick={onExportCsv}
              disabled={table.loading}
            />
            <PageAction
              icon={FileDown}
              label={t('common.exportPdf')}
              variant="primary"
              onClick={onExportPdf}
              disabled={table.loading}
            />
          </>
        }
        filters={
          <>
            <ToolbarFilterSelect
              id="report-kind"
              label={t('reports.reportType')}
              value={kind}
              onChange={(v) => setKind(v as ReportKind)}
              options={[
                { value: 'sales', label: t('reports.sales') },
                { value: 'inventory', label: t('reports.inventory') },
                { value: 'lowStock', label: t('reports.lowStock') },
                { value: 'customerBalances', label: t('reports.customerBalances') },
                { value: 'supplierBalances', label: t('reports.supplierBalances') },
              ]}
            />
            {kind === 'sales' ? (
              <>
                <ToolbarFilterInput
                  id="from"
                  type="date"
                  label={t('common.from')}
                  value={from}
                  onChange={setFrom}
                />
                <ToolbarFilterInput
                  id="to"
                  type="date"
                  label={t('common.to')}
                  value={to}
                  onChange={setTo}
                />
              </>
            ) : null}
          </>
        }
        filtersActive={kind !== 'sales'}
        count={table.rows.length}
      />

      {table.loading ? (
        <ListEmpty>{t('common.loading')}</ListEmpty>
      ) : table.rows.length === 0 ? (
        <ListEmpty>{t('reports.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {table.rows.map((row, idx) => (
            <ListCard key={idx} title={row[0]} trailing={row[row.length - 1]}>
              {row.slice(1, -1).map((cell, cellIdx) => (
                <ListCardMeta
                  key={cellIdx}
                  label={table.headers[cellIdx + 1] ?? ''}
                  value={cell}
                />
              ))}
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <tr>
              {table.headers.map((h) => (
                <th key={h} className="px-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.loading ? (
              <tr>
                <td className="px-4 py-5 text-[var(--color-ink-muted)]" colSpan={table.headers.length}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : table.rows.length === 0 ? (
              <tr>
                <td className="px-4 py-5 text-[var(--color-ink-muted)]" colSpan={table.headers.length}>
                  {t('reports.empty')}
                </td>
              </tr>
            ) : (
              table.rows.map((row, idx) => (
                <tr key={idx} className="border-b border-[var(--color-line)] last:border-0 hover:bg-[var(--color-accent-soft)]/50">
                  {row.map((cell, cellIdx) => (
                    <td key={cellIdx} className="px-3 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>
    </div>
  )
}

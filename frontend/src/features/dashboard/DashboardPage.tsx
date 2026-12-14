import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Package, ShoppingCart, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Money } from '@/components/ui/money'
import { DailySalesChart, type DailySalesPoint } from '@/features/dashboard/DailySalesChart'
import { useAuth } from '@/hooks/use-auth'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { PagedResult } from '@/types/paging'
import type { InventoryLevel } from '@/types/products'

type CustomerRow = {
  id: string
  name: string
  phone: string | null
  balance: number
}

type DashboardSummary = {
  todaySaleCount: number
  todaySaleTotal: number
  receivablesCount: number
  receivablesTotal: number
  openSalesCount: number
  openSalesBalance: number
}

type SalesSeries = {
  from: string
  to: string
  days: DailySalesPoint[]
}

export function DashboardPage() {
  const { t } = useTranslation()
  const { user, hasPermission } = useAuth()
  const canInventory = hasPermission('inventory.manage') || hasPermission('reports.view')
  const canCustomers = hasPermission('customers.manage') || hasPermission('pos.use')
  const canSales = hasPermission('sales.view') || hasPermission('pos.use')
  const canPos = hasPermission('pos.use')
  const canSummary = hasPermission('dashboard.view')

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: () => api<DashboardSummary>('/api/dashboard/summary'),
    enabled: canSummary,
    staleTime: 30_000,
  })

  const salesSeriesQuery = useQuery({
    queryKey: ['dashboard-sales-daily', 14],
    queryFn: () => api<SalesSeries>('/api/dashboard/sales-daily?days=14'),
    enabled: canSummary,
    staleTime: 30_000,
  })

  const lowStockQuery = useQuery({
    queryKey: ['dashboard-low-stock'],
    queryFn: () =>
      api<PagedResult<InventoryLevel>>('/api/inventory/levels?lowStockOnly=true&pageSize=8'),
    enabled: canInventory,
    staleTime: 30_000,
  })

  const owingQuery = useQuery({
    queryKey: ['dashboard-owing'],
    queryFn: () => api<PagedResult<CustomerRow>>('/api/customers?owedOnly=true&pageSize=8'),
    enabled: canCustomers,
    staleTime: 30_000,
  })

  const summary = summaryQuery.data
  const lowStock = lowStockQuery.data?.items ?? []
  const lowStockTotal = lowStockQuery.data?.totalCount ?? 0
  const owing = owingQuery.data?.items ?? []
  const owingTotal = owingQuery.data?.totalCount ?? 0

  return (
    <div className="ui-scroll-page space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="ui-page-title">{t('dashboard.title')}</h1>
          <p className="ui-page-sub">{t('dashboard.welcome', { name: user?.displayName ?? '' })}</p>
        </div>
        {canPos ? (
          <Link
            to="/pos"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-on-accent)] shadow-[var(--shadow-soft)] hover:bg-[var(--color-accent-hover)]"
          >
            <ShoppingCart className="size-4" aria-hidden />
            {t('dashboard.openPos')}
          </Link>
        ) : null}
      </div>

      {canSummary ? (
        <div className="grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-line)] bg-[var(--color-line)] sm:grid-cols-3">
          <SummaryStat
            to={canSales ? '/sales' : undefined}
            label={t('dashboard.todaySales')}
            loading={summaryQuery.isLoading}
            detail={
              summary
                ? t('dashboard.saleCount', { count: summary.todaySaleCount })
                : undefined
            }
            amount={summary?.todaySaleTotal}
          />
          <SummaryStat
            to={canCustomers ? '/customers' : undefined}
            label={t('dashboard.receivables')}
            loading={summaryQuery.isLoading}
            detail={
              summary
                ? t('dashboard.owingCount', { count: summary.receivablesCount })
                : undefined
            }
            amount={summary?.receivablesTotal}
            emphasize={Boolean(summary && summary.receivablesTotal > 0)}
          />
          <SummaryStat
            to={canSales ? '/sales' : undefined}
            label={t('dashboard.openSales')}
            loading={summaryQuery.isLoading}
            detail={
              summary
                ? t('dashboard.openSalesCount', { count: summary.openSalesCount })
                : undefined
            }
            amount={summary?.openSalesBalance}
            emphasize={Boolean(summary && summary.openSalesBalance > 0)}
          />
        </div>
      ) : null}

      {canSummary ? (
        <section className="ui-card overflow-hidden">
          <div className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-[var(--color-ink)]">
                {t('dashboard.salesChartTitle')}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                {t('dashboard.salesChartSubtitle')}
              </p>
            </div>
            {canSales ? (
              <Link
                to="/sales"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-accent)] hover:underline"
              >
                {t('nav.sales')}
                <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden />
              </Link>
            ) : null}
          </div>
          <div className="px-4 py-3">
            <DailySalesChart
              days={salesSeriesQuery.data?.days ?? []}
              loading={salesSeriesQuery.isLoading}
            />
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {canInventory ? (
          <AttentionPanel
            icon={Package}
            title={t('dashboard.lowStockTitle')}
            subtitle={t('dashboard.lowStockSubtitle')}
            href="/inventory?low=1"
            linkLabel={t('dashboard.viewInventory')}
            loading={lowStockQuery.isLoading}
            empty={lowStock.length === 0}
            emptyLabel={t('dashboard.lowStockOk')}
            tone="danger"
          >
            <ul className="divide-y divide-[var(--color-line)]">
              {lowStock.map((row) => (
                <li key={row.productId} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--color-ink)]">{row.name}</div>
                    <div className="font-mono text-xs text-[var(--color-ink-muted)]">{row.sku}</div>
                  </div>
                  <div className="shrink-0 text-end text-xs">
                    <div className="font-mono font-semibold text-[var(--color-danger)]">
                      {row.quantityOnHandDisplay} {row.displayUnit}
                    </div>
                    <div className="text-[var(--color-ink-muted)]">
                      {t('dashboard.minStock', {
                        qty: `${row.minStockDisplay} ${row.displayUnit}`,
                      })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            {lowStockTotal > lowStock.length ? (
              <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                {t('dashboard.showingOf', { shown: lowStock.length, total: lowStockTotal })}
              </p>
            ) : null}
          </AttentionPanel>
        ) : null}

        {canCustomers ? (
          <AttentionPanel
            icon={Users}
            title={t('dashboard.owingTitle')}
            subtitle={
              summary && summary.receivablesTotal > 0
                ? t('dashboard.owingSubtitleWithTotal')
                : t('dashboard.owingSubtitle')
            }
            href="/customers"
            linkLabel={t('dashboard.viewCustomers')}
            loading={owingQuery.isLoading}
            empty={owing.length === 0}
            emptyLabel={t('dashboard.owingOk')}
            tone="accent"
            headerExtra={
              summary && summary.receivablesTotal > 0 ? (
                <Money
                  usd={summary.receivablesTotal}
                  className="text-xs font-semibold text-[var(--color-danger)]"
                />
              ) : null
            }
          >
            <ul className="divide-y divide-[var(--color-line)]">
              {owing.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--color-ink)]">{c.name}</div>
                    {c.phone ? (
                      <div className="truncate text-xs text-[var(--color-ink-muted)]">{c.phone}</div>
                    ) : null}
                  </div>
                  <Money usd={c.balance} className="shrink-0 text-sm font-semibold text-[var(--color-danger)]" />
                </li>
              ))}
            </ul>
            {owingTotal > owing.length ? (
              <p className="mt-2 text-xs text-[var(--color-ink-muted)]">
                {t('dashboard.showingOf', { shown: owing.length, total: owingTotal })}
              </p>
            ) : null}
          </AttentionPanel>
        ) : null}
      </div>
    </div>
  )
}

function SummaryStat({
  to,
  label,
  detail,
  amount,
  loading,
  emphasize,
}: {
  to?: string
  label: string
  detail?: string
  amount?: number
  loading: boolean
  emphasize?: boolean
}) {
  const { t } = useTranslation()
  const body = (
    <>
      <div className="text-xs font-medium text-[var(--color-ink-muted)]">{label}</div>
      {loading ? (
        <div className="mt-1 text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</div>
      ) : (
        <>
          <Money
            usd={amount ?? 0}
            className={cn(
              'mt-1 block text-base font-semibold tracking-tight',
              emphasize ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]',
            )}
          />
          {detail ? <div className="mt-0.5 text-xs text-[var(--color-ink-muted)]">{detail}</div> : null}
        </>
      )}
    </>
  )

  const className =
    'block bg-[var(--color-surface)] px-4 py-3 transition-colors hover:bg-[var(--color-surface-raised)]'

  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

type PanelProps = {
  icon: typeof Package
  title: string
  subtitle: string
  href: string
  linkLabel: string
  loading: boolean
  empty: boolean
  emptyLabel: string
  tone: 'danger' | 'accent'
  headerExtra?: ReactNode
  children: ReactNode
}

function AttentionPanel({
  icon: Icon,
  title,
  subtitle,
  href,
  linkLabel,
  loading,
  empty,
  emptyLabel,
  tone,
  headerExtra,
  children,
}: PanelProps) {
  const { t } = useTranslation()
  return (
    <section
      className={cn(
        'ui-card flex min-h-[16rem] flex-col overflow-hidden',
        tone === 'danger' && 'border-[var(--color-danger)]/20',
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[var(--color-line)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-grid size-8 place-items-center rounded-[var(--radius-md)]',
                tone === 'danger'
                  ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]'
                  : 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]',
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <h2 className="truncate text-sm font-semibold tracking-tight text-[var(--color-ink)]">{title}</h2>
            {headerExtra}
          </div>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)]">{subtitle}</p>
        </div>
        <Link
          to={href}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-accent)] hover:underline"
        >
          {linkLabel}
          <ArrowRight className="size-3.5 rtl:rotate-180" aria-hidden />
        </Link>
      </div>
      <div className="min-h-0 flex-1 px-4 py-3">
        {loading ? (
          <p className="text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</p>
        ) : empty ? (
          <p className="py-6 text-center text-sm text-[var(--color-ink-muted)]">{emptyLabel}</p>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

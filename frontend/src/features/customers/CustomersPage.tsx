import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Wallet } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataHeaderRow, DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { CurrencyToggle } from '@/components/ui/currency-toggle'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Money } from '@/components/ui/money'
import { Select } from '@/components/ui/select'
import type { CurrencyCode } from '@/types/fx'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterToggle } from '@/components/ui/list-page-header'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { SelectionToolbar } from '@/components/ui/selection-toolbar'
import { PaymentStatusBadge } from '@/features/sales/PaymentStatusBadge'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { useRowSelection } from '@/hooks/use-row-selection'
import { formatDateTime, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { PagedResult } from '@/types/paging'
import type { CustomerLedgerEntry, Sale } from '@/types/sales'

type Customer = {
  id: string
  name: string
  phone: string | null
  email: string | null
  notes: string | null
  balance: number
  isActive: boolean
}

/** Owed balance in danger styling; settled accounts muted. */
function BalanceText({ balance }: { balance: number }) {
  const { t } = useTranslation()
  if (balance > 0) {
    return <Money usd={balance} className="font-medium text-[var(--color-danger)]" />
  }
  return (
    <span className="text-[var(--color-ink-muted)]">
      {balance === 0 ? t('customers.settled') : null}
      {balance < 0 ? <Money usd={balance} /> : null}
    </span>
  )
}

export function CustomersPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const queryClient = useQueryClient()
  const [quickName, setQuickName] = useState('')
  const [search, setSearch] = useState('')
  const [owedOnly, setOwedOnly] = useState(false)
  const [drawerPaymentAmount, setDrawerPaymentAmount] = useState('')
  const [sort, setSort] = useState<'name' | 'balance'>('name')
  const [dir, setDir] = useState<SortDir>('asc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()
  const [paymentCustomerId, setPaymentCustomerId] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentCurrency, setPaymentCurrency] = useState<CurrencyCode>('USD')
  const [drawerPaymentCurrency, setDrawerPaymentCurrency] = useState<CurrencyCode>('USD')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useResetPageOnChange(resetPage, [search, owedOnly])

  const listQuery = useQuery({
    queryKey: ['customers', search, owedOnly, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (search.trim()) params.set('q', search.trim())
      if (owedOnly) params.set('owedOnly', 'true')
      return api<PagedResult<Customer>>(`/api/customers?${params}`)
    },
  })

  const paymentOptionsQuery = useQuery({
    queryKey: ['customers-options'],
    queryFn: () => api<PagedResult<Customer>>('/api/customers?pageSize=200'),
  })

  const detailQuery = useQuery({
    queryKey: ['customer', selectedId],
    queryFn: () => api<Customer>(`/api/customers/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const customerSalesQuery = useQuery({
    queryKey: ['customer-sales', selectedId],
    queryFn: () => api<PagedResult<Sale>>(`/api/sales?customerId=${selectedId}&pageSize=20`),
    enabled: Boolean(selectedId),
  })

  const ledgerQuery = useQuery({
    queryKey: ['customer-ledger', selectedId],
    queryFn: () => api<CustomerLedgerEntry[]>(`/api/customers/${selectedId}/ledger`),
    enabled: Boolean(selectedId),
  })

  useEffect(() => {
    if (!detailQuery.data) return
    setEditName(detailQuery.data.name)
    setEditPhone(detailQuery.data.phone ?? '')
    setEditEmail(detailQuery.data.email ?? '')
    setEditNotes(detailQuery.data.notes ?? '')
  }, [detailQuery.data])

  const rows = useMemo(() => {
    const items = listQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessor = sort === 'balance' ? (c: Customer) => c.balance : (c: Customer) => c.name
    return [...items].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [listQuery.data?.items, sort, dir])
  const paymentOptions = paymentOptionsQuery.data?.items ?? []
  const rowIds = useMemo(() => rows.map((c) => c.id), [rows])
  const selection = useRowSelection(rowIds)

  const quickCreateMutation = useMutation({
    mutationFn: () =>
      api('/api/customers', {
        method: 'POST',
        body: { name: quickName, phone: null, email: null, notes: null },
      }),
    onSuccess: async () => {
      setQuickName('')
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api(`/api/customers/${selectedId}`, {
        method: 'PUT',
        body: {
          name: editName,
          phone: editPhone || null,
          email: editEmail || null,
          notes: editNotes || null,
          isActive: true,
        },
      }),
    onSuccess: async () => {
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['customer', selectedId] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/customers/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null)
      if (selectedId === deleteTarget?.id) setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ deactivated: number }>('/api/customers/bulk-deactivate', {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async (_data, ids) => {
      setBulkDeleteOpen(false)
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
      selection.clear()
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const paymentMutation = useMutation({
    mutationFn: ({
      customerId,
      amount,
      currency,
    }: {
      customerId: string
      amount: string
      currency: CurrencyCode
    }) =>
      api(`/api/customers/${customerId}/payments`, {
        method: 'POST',
        body: { amount: Number(amount), currency, notes: null },
      }),
    onSuccess: async () => {
      setPaymentAmount('')
      setDrawerPaymentAmount('')
      setPaymentCurrency('USD')
      setDrawerPaymentCurrency('USD')
      setError(null)
      await Promise.all(
        ['customers', 'customer', 'customer-sales', 'customer-ledger', 'sales', 'sale'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      )
    },
    onError: (err: Error) => setError(err.message),
  })

  function onQuickCreate(e: FormEvent, close: () => void) {
    e.preventDefault()
    quickCreateMutation.mutate(undefined, { onSuccess: () => close() })
  }

  function onPayment(e: FormEvent, close: () => void) {
    e.preventDefault()
    paymentMutation.mutate(
      { customerId: paymentCustomerId, amount: paymentAmount, currency: paymentCurrency },
      { onSuccess: () => close() },
    )
  }

  function onDrawerPayment(e: FormEvent) {
    e.preventDefault()
    if (selectedId)
      paymentMutation.mutate({
        customerId: selectedId,
        amount: drawerPaymentAmount,
        currency: drawerPaymentCurrency,
      })
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.customers')}
        subtitle={t('customers.subtitle')}
        actions={
          <>
            <QuickAddPopover icon={Wallet} label={t('customers.recordPayment')} align="end">
              {({ close }) => (
                <form onSubmit={(e) => onPayment(e, close)} className="space-y-3">
                  <div>
                    <Label htmlFor="pcust">{t('nav.customers')}</Label>
                    <Select
                      id="pcust"
                      required
                      value={paymentCustomerId}
                      onChange={setPaymentCustomerId}
                      options={[
                        { value: '', label: t('common.select') },
                        ...paymentOptions.map((c) => ({
                          value: c.id,
                          label: c.name,
                        })),
                      ]}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="pamt">{t('customers.amount')}</Label>
                    <CurrencyToggle value={paymentCurrency} onChange={setPaymentCurrency} />
                  </div>
                  <Input
                    id="pamt"
                    required
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="font-mono"
                  />
                  <Button type="submit" size="sm" disabled={paymentMutation.isPending}>
                    {t('customers.postPayment')}
                  </Button>
                </form>
              )}
            </QuickAddPopover>
            <QuickAddPopover fullFormTo="/customers/new" fullFormLabel={t('customers.createTitle')}>
              {({ close }) => (
                <form onSubmit={(e) => onQuickCreate(e, close)} className="space-y-3">
                  <div>
                    <Label htmlFor="qname">{t('common.name')}</Label>
                    <Input
                      id="qname"
                      required
                      value={quickName}
                      onChange={(e) => setQuickName(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="submit" size="sm" disabled={quickCreateMutation.isPending}>
                      {t('common.save')}
                    </Button>
                    {error ? <span className="text-xs text-[var(--color-danger)]">{error}</span> : null}
                  </div>
                </form>
              )}
            </QuickAddPopover>
          </>
        }
        search={{ value: search, onChange: setSearch }}
        filters={<ToolbarFilterToggle checked={owedOnly} onChange={setOwedOnly} label={t('customers.owedOnly')} />}
        filtersActive={owedOnly}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as 'name' | 'balance'),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'name', label: t('common.sortName') },
            { value: 'balance', label: t('common.sortBalance') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: listQuery.data?.totalCount ?? 0,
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

      {rows.length === 0 ? (
        <ListEmpty>{t('customers.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((c) => (
            <ListCard
              key={c.id}
              selectable
              selected={selection.isSelected(c.id)}
              selectionActive={selection.selectedCount > 0}
              onSelectChange={() => selection.toggle(c.id)}
              onOpen={() => {
                setError(null)
                setSelectedId(c.id)
              }}
              onDelete={() => setDeleteTarget(c)}
              title={c.name}
              subtitle={c.phone ?? '—'}
              trailing={<BalanceText balance={c.balance} />}
            >
              {c.email ? <ListCardMeta label={t('common.email')} value={c.email} /> : null}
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
              <th className="px-3 font-medium">{t('common.name')}</th>
              <th className="px-3 font-medium">{t('common.phone')}</th>
              <th className="px-3 font-medium">{t('common.balance')}</th>
            </DataHeaderRow>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={5}>
                  {t('customers.empty')}
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <DataRow
                  key={c.id}
                  selectable
                  selected={selection.isSelected(c.id)}
                  onSelectChange={() => selection.toggle(c.id)}
                  onOpen={() => {
                    setError(null)
                    setSelectedId(c.id)
                  }}
                  onDelete={() => setDeleteTarget(c)}
                >
                  <td className="px-3 py-1.5">{c.name}</td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">{c.phone ?? '—'}</td>
                  <td className="px-3 py-1.5 text-xs">
                    <BalanceText balance={c.balance} />
                  </td>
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
            <Button type="submit" form="customer-edit-form" disabled={updateMutation.isPending}>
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
          <div className="space-y-5">
            {detailQuery.data && detailQuery.data.balance > 0 ? (
              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 p-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--color-danger)]">
                    {t('customers.owedBanner', { amount: '' })}
                    <Money usd={detailQuery.data.balance} className="ms-1" />
                  </p>
                  <p className="text-xs text-[var(--color-ink-muted)]">{t('customers.owedBannerHint')}</p>
                </div>
                <form onSubmit={onDrawerPayment} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--color-ink-muted)]">{t('fx.payIn')}</span>
                    <CurrencyToggle
                      value={drawerPaymentCurrency}
                      onChange={setDrawerPaymentCurrency}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label={t('customers.amount')}
                      placeholder={t('customers.amount')}
                      required
                      value={drawerPaymentAmount}
                      onChange={(e) => setDrawerPaymentAmount(e.target.value)}
                      className="font-mono"
                    />
                    <Button type="submit" size="sm" disabled={paymentMutation.isPending}>
                      {t('customers.postPayment')}
                    </Button>
                  </div>
                </form>
              </div>
            ) : null}

            <form
              id="customer-edit-form"
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                updateMutation.mutate()
              }}
            >
              <div>
                <Label htmlFor="edit-name">{t('common.name')}</Label>
                <Input id="edit-name" required value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-phone">{t('common.phone')}</Label>
                <Input id="edit-phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-email">{t('common.email')}</Label>
                <Input id="edit-email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="edit-notes">{t('common.notes')}</Label>
                <Input id="edit-notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
              </div>
              {detailQuery.data ? (
                <p className="text-xs text-[var(--color-ink-muted)]">
                  {t('common.balance')}: <BalanceText balance={detailQuery.data.balance} />
                </p>
              ) : null}
            </form>

            <section className="space-y-1.5">
              <h3 className="text-xs font-medium text-[var(--color-ink-muted)]">{t('customers.sales')}</h3>
              {(customerSalesQuery.data?.items ?? []).length === 0 ? (
                <p className="text-xs text-[var(--color-ink-muted)]">{t('customers.noSales')}</p>
              ) : (
                <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)] text-sm">
                  {(customerSalesQuery.data?.items ?? []).map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-xs text-[var(--color-ink-muted)]">
                          {formatDateTime(s.soldAt, locale)}
                        </div>
                        <PaymentStatusBadge status={s.paymentStatus} />
                      </div>
                      <div className="text-end font-mono text-xs">
                        <div className="font-medium">{s.total.toFixed(2)}</div>
                        {s.balanceDue > 0 ? (
                          <div className="text-[var(--color-danger)]">
                            {t('sales.due')} {s.balanceDue.toFixed(2)}
                          </div>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-1.5">
              <h3 className="text-xs font-medium text-[var(--color-ink-muted)]">{t('customers.activity')}</h3>
              {(ledgerQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-[var(--color-ink-muted)]">{t('customers.noActivity')}</p>
              ) : (
                <ul className="divide-y divide-[var(--color-line)] rounded-[var(--radius-md)] border border-[var(--color-line)] text-sm">
                  {(ledgerQuery.data ?? []).map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <div className="min-w-0">
                        <div className="font-medium">
                          {t(`customers.ledgerTypes.${e.txType}`, { defaultValue: e.txType })}
                        </div>
                        <div className="text-xs text-[var(--color-ink-muted)]">
                          {formatDateTime(e.createdAt, locale)}
                        </div>
                      </div>
                      <div className="text-end font-mono text-xs">
                        <div className={cn('font-medium', e.amount < 0 && 'text-[var(--color-ink-muted)]')}>
                          {e.amount > 0 ? '+' : ''}
                          {e.amount.toFixed(2)}
                        </div>
                        <div className="text-[var(--color-ink-muted)]">
                          {t('customers.balanceAfter')} {e.balanceAfter.toFixed(2)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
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

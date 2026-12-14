import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ListPageHeader } from '@/components/ui/list-page-header'
import { Money } from '@/components/ui/money'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/use-auth'
import { useMediaQuery } from '@/hooks/use-media-query'
import { usePresence } from '@/hooks/use-presence'
import { formatDateTime, formatMoney, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { TillPanel } from './TillPanel'

type DayTotals = {
  date: string
  income: number
  cashIn: number
  spent: number
  netCash: number
}

type CalendarResponse = {
  year: number
  month: number
  days: DayTotals[]
}

type Summary = {
  from: string
  to: string
  income: number
  cashIn: number
  spent: number
  netCash: number
  receivablesTotal: number
  payablesTotal: number
}

type Txn = {
  id: string
  kind: string
  at: string
  amount: number
  label: string
  referenceId: string | null
  category: string | null
  notes: string | null
  paidFromTill?: boolean | null
  shiftId?: string | null
}

type DayShift = {
  id: string
  status: string
  openedAt: string
  closedAt: string | null
  openedByName: string | null
  floatUsd: number
  floatSecondary: number
  varianceUsd: number | null
  varianceSecondary: number | null
  leftUsd: number | null
  leftSecondary: number | null
}

type DayResponse = {
  date: string
  shifts: DayShift[]
  transactions: Txn[]
}

type ExpensePayload = {
  expenseDate: string
  amount: number
  category: string
  notes: string | null
  paidFromTill: boolean
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function toDateKey(y: number, m: number, d: number) {
  return `${y}-${pad2(m)}-${pad2(d)}`
}

function todayKey() {
  const n = new Date()
  return toDateKey(n.getFullYear(), n.getMonth() + 1, n.getDate())
}

function parseDateKey(key: string) {
  const [y, m, d] = key.split('-').map(Number)
  return { y, m, d }
}

function shiftDateKey(key: string, deltaDays: number) {
  const { y, m, d } = parseDateKey(key)
  const dt = new Date(y, m - 1, d + deltaDays)
  return toDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}

function monthBounds(year: number, month: number) {
  const last = new Date(year, month, 0).getDate()
  return {
    from: toDateKey(year, month, 1),
    to: toDateKey(year, month, last),
  }
}

const CATEGORIES = ['rent', 'utilities', 'wages', 'supplies', 'other'] as const

export function MoneyPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const { hasPermission } = useAuth()
  const canTill =
    hasPermission('pos.use') || hasPermission('reports.view') || hasPermission('dashboard.view')
  const isLg = useMediaQuery('(min-width: 1024px)')
  const queryClient = useQueryClient()
  const today = todayKey()
  const [year, setYear] = useState(() => parseDateKey(today).y)
  const [month, setMonth] = useState(() => parseDateKey(today).m)
  const [selected, setSelected] = useState(today)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [editExpense, setEditExpense] = useState<Txn | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const bounds = useMemo(() => monthBounds(year, month), [year, month])

  const calendarQuery = useQuery({
    queryKey: ['money-calendar', year, month],
    queryFn: () => api<CalendarResponse>(`/api/money/calendar?year=${year}&month=${month}`),
  })

  const summaryQuery = useQuery({
    queryKey: ['money-summary', bounds.from, bounds.to],
    queryFn: () => api<Summary>(`/api/money/summary?from=${bounds.from}&to=${bounds.to}`),
  })

  const dayQuery = useQuery({
    queryKey: ['money-day', selected],
    queryFn: () => api<DayResponse>(`/api/money/day?date=${selected}`),
  })

  const dayMap = useMemo(() => {
    const map = new Map<string, DayTotals>()
    for (const d of calendarQuery.data?.days ?? []) map.set(d.date.slice(0, 10), d)
    return map
  }, [calendarQuery.data])

  function selectDate(key: string) {
    const { y, m } = parseDateKey(key)
    setSelected(key)
    setYear(y)
    setMonth(m)
  }

  function shiftMonth(delta: number) {
    const d = new Date(year, month - 1 + delta, 1)
    const y = d.getFullYear()
    const m = d.getMonth() + 1
    setYear(y)
    setMonth(m)
    const inMonth = selected.startsWith(`${y}-${pad2(m)}`)
    if (!inMonth) {
      const todayParsed = parseDateKey(today)
      selectDate(
        todayParsed.y === y && todayParsed.m === m ? today : toDateKey(y, m, 1),
      )
    }
  }

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['money-calendar'] })
    void queryClient.invalidateQueries({ queryKey: ['money-summary'] })
    void queryClient.invalidateQueries({ queryKey: ['money-day'] })
    void queryClient.invalidateQueries({ queryKey: ['till-current'] })
    void queryClient.invalidateQueries({ queryKey: ['till-last-closed'] })
  }

  const createMutation = useMutation({
    mutationFn: (body: ExpensePayload) => api('/api/expenses', { method: 'POST', body }),
    onSuccess: () => invalidate(),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: ExpensePayload }) =>
      api(`/api/expenses/${id}`, { method: 'PUT', body }),
    onSuccess: () => {
      setEditExpense(null)
      invalidate()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteId(null)
      invalidate()
    },
  })

  async function submitExpense(
    e: FormEvent<HTMLFormElement>,
    category: string,
    opts: { close?: () => void; editId?: string },
  ) {
    e.preventDefault()
    setFormError(null)
    const fd = new FormData(e.currentTarget)
    const amount = Number(fd.get('amount'))
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError(t('money.invalidAmount'))
      return
    }
    const body: ExpensePayload = {
      expenseDate: String(fd.get('expenseDate') || selected),
      amount,
      category,
      notes: String(fd.get('notes') || '').trim() || null,
      paidFromTill: fd.get('paidFromTill') === 'on',
    }
    try {
      if (opts.editId) await updateMutation.mutateAsync({ id: opts.editId, body })
      else {
        await createMutation.mutateAsync(body)
        opts.close?.()
        e.currentTarget.reset()
      }
    } catch {
      setFormError(t('common.error'))
    }
  }

  const summary = summaryQuery.data
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const startPad = (firstWeekday + 6) % 7
  const daysInMonth = new Date(year, month, 0).getDate()
  const monthLabel = new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, 1))

  const selectedLabel = new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(parseDateKey(selected).y, parseDateKey(selected).m - 1, parseDateKey(selected).d))

  const weekdayLabels = useMemo(() => {
    const base = new Date(2024, 0, 1)
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base)
      d.setDate(base.getDate() + i)
      return new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', { weekday: 'short' }).format(d)
    })
  }, [locale])

  const detailTxns = (dayQuery.data?.transactions ?? []).filter((x) => x.kind !== 'income')
  const dayShifts = dayQuery.data?.shifts ?? []
  const dayGroups = useMemo(() => {
    const byShift = new Map<string, Txn[]>()
    const outside: Txn[] = []
    for (const txn of detailTxns) {
      if (txn.shiftId) {
        const list = byShift.get(txn.shiftId) ?? []
        list.push(txn)
        byShift.set(txn.shiftId, list)
      } else {
        outside.push(txn)
      }
    }
    const groups: { key: string; shift: DayShift | null; txns: Txn[] }[] = []
    for (const shift of dayShifts) {
      groups.push({ key: shift.id, shift, txns: byShift.get(shift.id) ?? [] })
    }
    for (const [id, txns] of byShift) {
      if (!dayShifts.some((s) => s.id === id)) {
        groups.push({ key: id, shift: null, txns })
      }
    }
    if (outside.length > 0) {
      groups.push({ key: 'outside', shift: null, txns: outside })
    }
    return groups
  }, [detailTxns, dayShifts])
  const dayTotals = dayMap.get(selected)
  const editOpen = editExpense !== null
  const { mounted: editMounted, shown: editShown } = usePresence(editOpen, 160)
  const { mounted: pickerMounted, shown: pickerShown } = usePresence(pickerOpen, 160)
  const editSnapshot = useRef(editExpense)
  if (editExpense) editSnapshot.current = editExpense
  const editView = editExpense ?? editSnapshot.current

  return (
    <div className="ui-fill-page gap-3">
      <ListPageHeader
        className="shrink-0"
        title={t('money.title')}
        subtitle={isLg ? t('money.subtitle') : undefined}
        actions={
          <QuickAddPopover icon={Plus} label={t('money.addExpense')} align="end">
            {({ close }) => (
              <ExpenseFields
                defaultDate={selected}
                defaultCategory="other"
                busy={createMutation.isPending}
                error={formError}
                submitLabel={t('common.save')}
                onSubmit={(e, category) => void submitExpense(e, category, { close })}
              />
            )}
          </QuickAddPopover>
        }
      />

      {canTill ? <TillPanel /> : null}

      <div className="grid shrink-0 gap-px overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-line)] bg-[var(--color-line)] grid-cols-2 lg:grid-cols-5">
        <SummaryCell
          label={t('money.income')}
          hint={isLg ? t('money.incomeHint') : undefined}
          amount={summary?.income}
          loading={summaryQuery.isLoading}
        />
        <SummaryCell
          label={t('money.cashIn')}
          hint={isLg ? t('money.cashInHint') : undefined}
          amount={summary?.cashIn}
          loading={summaryQuery.isLoading}
        />
        <SummaryCell
          label={t('money.spent')}
          hint={isLg ? t('money.spentHint') : undefined}
          amount={summary?.spent}
          loading={summaryQuery.isLoading}
          emphasize={Boolean(summary && summary.spent > 0)}
        />
        <SummaryCell
          label={t('money.netCash')}
          hint={isLg ? t('money.netCashHint') : undefined}
          amount={summary?.netCash}
          loading={summaryQuery.isLoading}
          emphasize={Boolean(summary && summary.netCash < 0)}
        />
        <SummaryCell
          className="col-span-2 lg:col-span-1"
          label={t('money.customersOwe')}
          hint={isLg ? t('money.customersOweHint') : undefined}
          amount={summary?.receivablesTotal}
          loading={summaryQuery.isLoading}
          emphasize={Boolean(summary && summary.receivablesTotal > 0)}
          to="/customers"
        />
      </div>

      {summary && summary.payablesTotal > 0 ? (
        <p className="hidden shrink-0 text-xs text-[var(--color-ink-muted)] lg:block">
          {t('money.weOweSuppliers')}:{' '}
          <Money usd={summary.payablesTotal} className="inline font-medium text-[var(--color-ink)]" />
          {' · '}
          <Link to="/suppliers" className="text-[var(--color-accent)] hover:underline">
            {t('nav.suppliers')}
          </Link>
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-hidden lg:grid-cols-2">
        {/* Desktop month calendar */}
        <section className="ui-card hidden min-h-0 flex-col overflow-hidden lg:flex">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--color-line)] px-3 py-2.5">
            <button
              type="button"
              className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
              onClick={() => shiftMonth(-1)}
              aria-label={t('money.prevMonth')}
            >
              <ChevronLeft className="size-4 rtl:rotate-180" />
            </button>
            <h2 className="text-sm font-semibold tracking-tight text-[var(--color-ink)]">{monthLabel}</h2>
            <button
              type="button"
              className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
              onClick={() => shiftMonth(1)}
              aria-label={t('money.nextMonth')}
            >
              <ChevronRight className="size-4 rtl:rotate-180" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="grid grid-cols-7 gap-px bg-[var(--color-line)] p-px">
              {weekdayLabels.map((w) => (
                <div
                  key={w}
                  className="sticky top-0 z-[1] bg-[var(--color-surface)] px-1 py-1.5 text-center text-[0.65rem] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]"
                >
                  {w}
                </div>
              ))}
              {Array.from({ length: startPad }).map((_, i) => (
                <div key={`pad-${i}`} className="min-h-[4rem] bg-[var(--color-canvas)]/60" />
              ))}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1
                const key = toDateKey(year, month, day)
                const totals = dayMap.get(key)
                const isSelected = selected === key
                const isToday = key === today
                const cashIn = totals?.cashIn ?? 0
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectDate(key)}
                    className={cn(
                      'flex min-h-[4rem] flex-col items-stretch bg-[var(--color-surface)] px-1.5 py-1.5 text-start transition-colors hover:bg-[var(--color-surface-raised)]',
                      isSelected && 'ring-2 ring-inset ring-[var(--color-accent)]',
                      isToday && !isSelected && 'bg-[var(--color-accent-soft)]/40',
                    )}
                  >
                    <span
                      className={cn(
                        'text-xs font-medium',
                        isSelected ? 'text-[var(--color-accent)]' : 'text-[var(--color-ink-muted)]',
                      )}
                    >
                      {day}
                    </span>
                    {cashIn > 0 ? (
                      <span className="mt-auto truncate font-mono text-[0.7rem] font-semibold text-[var(--color-ink)]">
                        {formatMoney(cashIn, locale)}
                      </span>
                    ) : totals && totals.income > 0 ? (
                      <span className="mt-auto truncate text-[0.65rem] text-[var(--color-ink-muted)]">
                        {t('money.incomeShort')}
                      </span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Day transactions — fills remaining height; scrolls inside */}
        <section className="ui-card flex min-h-0 flex-col overflow-hidden">
          {/* Mobile day stepper */}
          <div className="ui-money-day-head flex shrink-0 items-center gap-1 px-2 py-2 lg:hidden">
            <button
              type="button"
              className="inline-grid size-10 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
              aria-label={t('money.prevDay')}
              onClick={() => selectDate(shiftDateKey(selected, -1))}
            >
              <ChevronLeft className="size-5 rtl:rotate-180" />
            </button>
            <button
              type="button"
              className="min-w-0 flex-1 rounded-[var(--radius-md)] px-2 py-1.5 text-center hover:bg-[var(--color-accent-soft)]/60"
              onClick={() => setPickerOpen(true)}
              aria-label={t('money.pickDate')}
            >
              <div className="flex items-center justify-center gap-1.5">
                <CalendarDays className="size-3.5 shrink-0 text-[var(--color-accent)]" aria-hidden />
                <span className="truncate text-sm font-semibold text-[var(--color-ink)]">{selectedLabel}</span>
              </div>
              <div className="mt-0.5 text-[0.65rem] text-[var(--color-ink-muted)]">{t('money.tapToPickDate')}</div>
            </button>
            <button
              type="button"
              className="inline-grid size-10 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
              aria-label={t('money.nextDay')}
              onClick={() => selectDate(shiftDateKey(selected, 1))}
            >
              <ChevronRight className="size-5 rtl:rotate-180" />
            </button>
          </div>

          {/* Desktop day header */}
          <div className="ui-money-day-head hidden shrink-0 items-center justify-between gap-2 px-4 py-3 lg:flex">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[var(--color-ink)]">
                {t('money.dayDetail', { date: selected })}
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">{t('money.dayDetailHint')}</p>
            </div>
            {dayTotals ? (
              <div className="shrink-0 text-end text-xs text-[var(--color-ink-muted)]">
                <div>
                  {t('money.cashIn')}:{' '}
                  <Money usd={dayTotals.cashIn} className="inline font-medium text-[var(--color-ink)]" />
                </div>
                <div>
                  {t('money.spent')}:{' '}
                  <Money usd={dayTotals.spent} className="inline font-medium text-[var(--color-ink)]" />
                </div>
              </div>
            ) : null}
          </div>

          {/* Mobile day totals strip */}
          {dayTotals ? (
            <div className="flex shrink-0 justify-between gap-3 border-b border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-xs text-[var(--color-ink-muted)] lg:hidden">
              <span>
                {t('money.cashIn')}:{' '}
                <Money usd={dayTotals.cashIn} className="inline font-medium text-[var(--color-ink)]" />
              </span>
              <span>
                {t('money.spent')}:{' '}
                <Money usd={dayTotals.spent} className="inline font-medium text-[var(--color-ink)]" />
              </span>
            </div>
          ) : null}

          <div className="ui-money-day-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            {dayQuery.isLoading ? (
              <p className="text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</p>
            ) : detailTxns.length === 0 && dayShifts.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--color-ink-muted)]">{t('money.dayEmpty')}</p>
            ) : (
              <div className="space-y-4">
                {dayGroups.map((group) => (
                  <div key={group.key}>
                    <DayShiftHeader shift={group.shift} locale={locale} />
                    {group.txns.length === 0 ? (
                      <p className="py-2 text-xs text-[var(--color-ink-muted)]">{t('money.shiftEmpty')}</p>
                    ) : (
                      <ul className="divide-y divide-[var(--color-line)]">
                        {group.txns.map((txn) => (
                          <DayTxnRow
                            key={`${txn.kind}-${txn.id}`}
                            txn={txn}
                            locale={locale}
                            onEdit={() => {
                              setFormError(null)
                              setEditExpense(txn)
                            }}
                            onDelete={() => setDeleteId(txn.id)}
                          />
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {pickerMounted ? (
        <ThemedDatePicker
          open={pickerShown}
          value={selected}
          locale={locale}
          weekdayLabels={weekdayLabels}
          onClose={() => setPickerOpen(false)}
          onSelect={(key) => {
            selectDate(key)
            setPickerOpen(false)
          }}
        />
      ) : null}

      {editMounted && editView ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className={cn('ui-modal-backdrop absolute inset-0 bg-[rgb(42_26_20_/45%)]', editShown && 'ui-modal-open')}
            aria-label={t('common.cancel')}
            onClick={() => setEditExpense(null)}
          />
          <div
            className={cn(
              'ui-modal-panel ui-card relative w-full max-w-md space-y-3 p-4 shadow-[var(--shadow-lift)]',
              editShown && 'ui-modal-open',
            )}
          >
            <h3 className="text-sm font-semibold">{t('money.editExpense')}</h3>
            <ExpenseFields
              key={editView.id}
              defaultDate={editView.at.slice(0, 10)}
              defaultAmount={String(editView.amount)}
              defaultCategory={editView.category ?? 'other'}
              defaultNotes={editView.notes ?? ''}
              defaultPaidFromTill={editView.paidFromTill !== false}
              busy={updateMutation.isPending}
              error={formError}
              submitLabel={t('common.save')}
              onSubmit={(e, category) => void submitExpense(e, category, { editId: editView.id })}
            />
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditExpense(null)}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleteId !== null}
        title={t('money.deleteExpenseTitle')}
        description={t('money.deleteExpenseBody')}
        busy={deleteMutation.isPending}
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) void deleteMutation.mutateAsync(deleteId)
        }}
      />
    </div>
  )
}

function ThemedDatePicker({
  open,
  value,
  locale,
  weekdayLabels,
  onClose,
  onSelect,
}: {
  open: boolean
  value: string
  locale: string
  weekdayLabels: string[]
  onClose: () => void
  onSelect: (key: string) => void
}) {
  const { t } = useTranslation()
  const today = todayKey()
  const parsed = parseDateKey(value)
  const [viewYear, setViewYear] = useState(parsed.y)
  const [viewMonth, setViewMonth] = useState(parsed.m)

  useEffect(() => {
    if (!open) return
    const p = parseDateKey(value)
    setViewYear(p.y)
    setViewMonth(p.m)
  }, [open, value])

  const monthLabel = new Intl.DateTimeFormat(locale === 'ar' ? 'ar' : 'en', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(viewYear, viewMonth - 1, 1))

  const startPad = (new Date(viewYear, viewMonth - 1, 1).getDay() + 6) % 7
  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate()

  function shiftView(delta: number) {
    const d = new Date(viewYear, viewMonth - 1 + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth() + 1)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        className={cn('ui-modal-backdrop absolute inset-0 bg-[rgb(42_26_20_/45%)]', open && 'ui-modal-open')}
        aria-label={t('common.close')}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('money.pickDate')}
        className={cn(
          'ui-modal-panel relative w-full max-w-sm overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-line-strong)] bg-[var(--color-surface)] shadow-[var(--shadow-lift)]',
          open && 'ui-modal-open',
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] px-3 py-2.5">
          <button
            type="button"
            className="inline-grid size-9 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
            onClick={() => shiftView(-1)}
            aria-label={t('money.prevMonth')}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
          <div className="text-sm font-semibold text-[var(--color-ink)]">{monthLabel}</div>
          <button
            type="button"
            className="inline-grid size-9 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
            onClick={() => shiftView(1)}
            aria-label={t('money.nextMonth')}
          >
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 p-3">
          {weekdayLabels.map((w) => (
            <div
              key={w}
              className="py-1 text-center text-[0.65rem] font-medium uppercase tracking-wide text-[var(--color-ink-muted)]"
            >
              {w}
            </div>
          ))}
          {Array.from({ length: startPad }).map((_, i) => (
            <div key={`p-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }, (_, i) => {
            const day = i + 1
            const key = toDateKey(viewYear, viewMonth, day)
            const isSelected = key === value
            const isToday = key === today
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelect(key)}
                className={cn(
                  'inline-grid aspect-square place-items-center rounded-[var(--radius-md)] text-sm transition-colors',
                  isSelected
                    ? 'bg-[var(--color-accent)] font-semibold text-[var(--color-on-accent)]'
                    : isToday
                      ? 'bg-[var(--color-accent-soft)] font-medium text-[var(--color-accent)]'
                      : 'text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]',
                )}
              >
                {day}
              </button>
            )
          })}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--color-line)] px-3 py-2.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              onSelect(today)
            }}
          >
            {t('money.today')}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function DayShiftHeader({ shift, locale }: { shift: DayShift | null; locale: string }) {
  const { t } = useTranslation()
  if (!shift) {
    return (
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
        {t('money.outsideTill')}
      </h3>
    )
  }
  const openLabel = formatDateTime(shift.openedAt, locale)
  const closedLabel = shift.closedAt ? formatDateTime(shift.closedAt, locale) : t('till.open')
  return (
    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--color-line)] pb-1.5">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
          {shift.status === 'open' ? t('money.shiftOpen') : t('money.shiftClosed')}
          {shift.openedByName ? ` · ${shift.openedByName}` : ''}
        </h3>
        <p className="mt-0.5 text-[0.65rem] text-[var(--color-ink-muted)]">
          {openLabel}
          {' → '}
          {closedLabel}
        </p>
      </div>
      {shift.varianceUsd != null ? (
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t('till.variance')}:{' '}
          <Money
            usd={shift.varianceUsd}
            className={cn(
              'inline font-medium',
              shift.varianceUsd !== 0 || (shift.varianceSecondary ?? 0) !== 0
                ? 'text-[var(--color-danger)]'
                : 'text-[var(--color-ink)]',
            )}
          />
        </p>
      ) : null}
    </div>
  )
}

function DayTxnRow({
  txn,
  locale,
  onEdit,
  onDelete,
}: {
  txn: Txn
  locale: string
  onEdit: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  return (
    <li className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-[var(--color-ink)]">{txn.label}</div>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--color-ink-muted)]">
          <span>{kindLabel(t, txn.kind)}</span>
          <span>·</span>
          <span>{formatDateTime(txn.at, locale)}</span>
          {txn.kind === 'cash_in' ? (
            <Link to="/sales" className="text-[var(--color-accent)] hover:underline">
              {t('nav.sales')}
            </Link>
          ) : null}
          {txn.kind === 'purchase' ? (
            <Link to="/purchases" className="text-[var(--color-accent)] hover:underline">
              {t('nav.purchases')}
            </Link>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Money
          usd={txn.amount}
          className={cn(
            'text-sm font-semibold',
            txn.kind === 'purchase' || txn.kind === 'expense'
              ? 'text-[var(--color-danger)]'
              : txn.kind === 'on_account'
                ? 'text-[var(--color-ink-muted)]'
                : 'text-[var(--color-ink)]',
          )}
        />
        {txn.kind === 'expense' ? (
          <>
            <button
              type="button"
              className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
              aria-label={t('common.edit')}
              onClick={onEdit}
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              className="inline-grid size-8 place-items-center rounded-[var(--radius-md)] text-[var(--color-danger)] hover:bg-[var(--color-accent-soft)]"
              aria-label={t('common.delete')}
              onClick={onDelete}
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        ) : null}
      </div>
    </li>
  )
}

function kindLabel(t: (key: string) => string, kind: string) {
  switch (kind) {
    case 'cash_in':
      return t('money.kindCashIn')
    case 'on_account':
      return t('money.kindOnAccount')
    case 'purchase':
      return t('money.kindPurchase')
    case 'expense':
      return t('money.kindExpense')
    default:
      return kind
  }
}

function SummaryCell({
  label,
  hint,
  amount,
  loading,
  emphasize,
  to,
  className,
}: {
  label: string
  hint?: string
  amount?: number
  loading: boolean
  emphasize?: boolean
  to?: string
  className?: string
}) {
  const { t } = useTranslation()
  const body = (
    <>
      <div className="text-xs font-medium text-[var(--color-ink-muted)]">{label}</div>
      {loading ? (
        <div className="mt-1 text-sm text-[var(--color-ink-muted)]">{t('common.loading')}</div>
      ) : (
        <Money
          usd={amount ?? 0}
          className={cn(
            'mt-1 block text-sm font-semibold tracking-tight sm:text-base',
            emphasize ? 'text-[var(--color-danger)]' : 'text-[var(--color-ink)]',
          )}
        />
      )}
      {hint ? (
        <div className="mt-0.5 text-[0.65rem] leading-snug text-[var(--color-ink-muted)]">{hint}</div>
      ) : null}
    </>
  )
  const cellClass = cn('block bg-[var(--color-surface)] px-3 py-2.5 sm:py-3', className)
  return to ? (
    <Link to={to} className={cn(cellClass, 'hover:bg-[var(--color-surface-raised)]')}>
      {body}
    </Link>
  ) : (
    <div className={cellClass}>{body}</div>
  )
}

function ExpenseFields({
  defaultDate,
  defaultAmount = '',
  defaultCategory,
  defaultNotes = '',
  defaultPaidFromTill = true,
  busy,
  error,
  submitLabel,
  onSubmit,
}: {
  defaultDate: string
  defaultAmount?: string
  defaultCategory: string
  defaultNotes?: string
  defaultPaidFromTill?: boolean
  busy: boolean
  error: string | null
  submitLabel: string
  onSubmit: (e: FormEvent<HTMLFormElement>, category: string) => void
}) {
  const { t } = useTranslation()
  const [category, setCategory] = useState(defaultCategory)

  return (
    <form onSubmit={(e) => onSubmit(e, category)} className="space-y-3">
      <div>
        <Label htmlFor="expenseDate">{t('money.date')}</Label>
        <Input id="expenseDate" name="expenseDate" type="date" required defaultValue={defaultDate} />
      </div>
      <div>
        <Label htmlFor="amount">{t('money.amountUsd')}</Label>
        <Input
          id="amount"
          name="amount"
          required
          inputMode="decimal"
          defaultValue={defaultAmount}
          className="font-mono"
        />
      </div>
      <div>
        <Label htmlFor="category">{t('money.category')}</Label>
        <Select
          id="category"
          value={category}
          onChange={setCategory}
          options={CATEGORIES.map((c) => ({
            value: c,
            label: t(`money.categories.${c}`),
          }))}
        />
      </div>
      <div>
        <Label htmlFor="notes">{t('money.notes')}</Label>
        <Input id="notes" name="notes" defaultValue={defaultNotes} />
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-[var(--color-ink)]">
        <input
          type="checkbox"
          name="paidFromTill"
          defaultChecked={defaultPaidFromTill}
          className="mt-0.5 size-4 rounded border-[var(--color-line)]"
        />
        <span>
          <span className="font-medium">{t('money.paidFromTill')}</span>
          <span className="mt-0.5 block text-xs text-[var(--color-ink-muted)]">
            {t('money.paidFromTillHint')}
          </span>
        </span>
      </label>
      {error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null}
      <Button type="submit" size="sm" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}

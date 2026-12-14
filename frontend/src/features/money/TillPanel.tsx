import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Money } from '@/components/ui/money'
import { useAuth } from '@/hooks/use-auth'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { formatNumber, normalizeLocale } from '@/i18n/locale'
import { ApiError, api } from '@/lib/api'
import { cn } from '@/lib/utils'

export type TillShift = {
  id: string
  status: 'open' | 'closed' | string
  openedAt: string
  openedBy: string | null
  openedByName: string | null
  floatUsd: number
  floatSecondary: number
  closedAt: string | null
  closedByName: string | null
  countedUsd: number | null
  countedSecondary: number | null
  expectedUsd: number
  expectedSecondary: number
  varianceUsd: number | null
  varianceSecondary: number | null
  notes: string | null
  cashSalesUsd: number
  cashSalesSecondary: number
  cashOutUsd: number
  cashOutSecondary: number
  leftUsd: number | null
  leftSecondary: number | null
}

/** Opener, or admin (settings.manage), may close the till. */
export function canCloseTillShift(
  shift: Pick<TillShift, 'openedBy'> | null | undefined,
  userId: string | undefined,
  canOverride: boolean,
): boolean {
  if (!shift) return false
  if (canOverride) return true
  if (!shift.openedBy) return true
  return !!userId && shift.openedBy === userId
}

export function invalidateTill(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ['till-current'] })
  void qc.invalidateQueries({ queryKey: ['till-last-closed'] })
}

export function useTill(options?: { refetchInterval?: number | false }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [floatUsd, setFloatUsd] = useState('0')
  const [floatSecondary, setFloatSecondary] = useState('0')
  const [countedUsd, setCountedUsd] = useState('')
  const [countedSecondary, setCountedSecondary] = useState('')
  const [leaveUsd, setLeaveUsd] = useState('')
  const [leaveSecondary, setLeaveSecondary] = useState('')
  const [notes, setNotes] = useState('')
  const seededOpenRef = useRef(false)
  const seededLeaveRef = useRef(false)
  const openKeyRef = useRef(crypto.randomUUID())
  const closeKeyRef = useRef(crypto.randomUUID())

  const currentQuery = useQuery({
    queryKey: ['till-current'],
    queryFn: () => api<TillShift | null>('/api/till/current'),
    refetchInterval: options?.refetchInterval ?? 30_000,
  })

  const lastQuery = useQuery({
    queryKey: ['till-last-closed'],
    queryFn: () => api<TillShift | null>('/api/till/last-closed'),
    enabled: !currentQuery.data,
  })

  // Prefill next open from cash left in drawer on last close.
  useEffect(() => {
    if (currentQuery.data || seededOpenRef.current) return
    const last = lastQuery.data
    if (!last || last.leftUsd == null || last.leftSecondary == null) return
    seededOpenRef.current = true
    setFloatUsd(String(last.leftUsd))
    setFloatSecondary(String(last.leftSecondary))
  }, [currentQuery.data, lastQuery.data])

  // Prefill leave float from this shift's opening float (once per open shift).
  useEffect(() => {
    const cur = currentQuery.data
    if (!cur) {
      seededLeaveRef.current = false
      return
    }
    if (seededLeaveRef.current) return
    seededLeaveRef.current = true
    setLeaveUsd(String(cur.floatUsd))
    setLeaveSecondary(String(cur.floatSecondary))
  }, [currentQuery.data])

  const openMutation = useMutation({
    mutationFn: () =>
      api<TillShift>('/api/till/open', {
        method: 'POST',
        body: {
          floatUsd: Number(floatUsd) || 0,
          floatSecondary: Number(floatSecondary) || 0,
          idempotencyKey: openKeyRef.current,
        },
      }),
    onSuccess: () => {
      setError(null)
      seededOpenRef.current = false
      openKeyRef.current = crypto.randomUUID()
      invalidateTill(qc)
    },
    onError: async (err) => {
      const { data } = await currentQuery.refetch()
      if (data) {
        setError(t('till.alreadyOpen'))
        invalidateTill(qc)
        return
      }
      if (err instanceof ApiError && err.code === 'till_already_open') {
        setError(t('till.alreadyOpen'))
        return
      }
      setError(t('till.openFailed'))
    },
  })

  const leaveNum = leaveUsd === '' ? null : Number(leaveUsd) || 0
  const leaveSecNum = leaveSecondary === '' ? null : Number(leaveSecondary) || 0
  const countedNum = countedUsd === '' ? null : Number(countedUsd) || 0
  const countedSecNum = countedSecondary === '' ? null : Number(countedSecondary) || 0
  const leaveOk =
    leaveNum != null &&
    leaveSecNum != null &&
    countedNum != null &&
    countedSecNum != null &&
    leaveNum >= 0 &&
    leaveSecNum >= 0 &&
    leaveNum <= countedNum &&
    leaveSecNum <= countedSecNum

  const closeMutation = useMutation({
    mutationFn: () =>
      api<TillShift>('/api/till/close', {
        method: 'POST',
        body: {
          countedUsd: Number(countedUsd) || 0,
          countedSecondary: Number(countedSecondary) || 0,
          leaveUsd: Number(leaveUsd) || 0,
          leaveSecondary: Number(leaveSecondary) || 0,
          notes: notes.trim() || null,
          idempotencyKey: closeKeyRef.current,
        },
      }),
    onSuccess: () => {
      setError(null)
      setCountedUsd('')
      setCountedSecondary('')
      setLeaveUsd('')
      setLeaveSecondary('')
      setNotes('')
      seededLeaveRef.current = false
      seededOpenRef.current = false
      closeKeyRef.current = crypto.randomUUID()
      openKeyRef.current = crypto.randomUUID()
      invalidateTill(qc)
    },
    onError: async (err) => {
      if (err instanceof ApiError && err.code === 'till_not_owner') {
        setError(t('till.notOwner'))
        return
      }
      const { data } = await currentQuery.refetch()
      if (!data) {
        // Close likely succeeded but the response was lost — sync UI to closed.
        setError(t('till.alreadyClosed'))
        setCountedUsd('')
        setCountedSecondary('')
        setLeaveUsd('')
        setLeaveSecondary('')
        setNotes('')
        seededLeaveRef.current = false
        seededOpenRef.current = false
        closeKeyRef.current = crypto.randomUUID()
        openKeyRef.current = crypto.randomUUID()
        invalidateTill(qc)
        return
      }
      if (err instanceof ApiError && err.code === 'till_already_closed') {
        setError(t('till.alreadyClosed'))
        return
      }
      setError(t('till.closeFailed'))
    },
  })

  return {
    current: currentQuery.data ?? null,
    last: lastQuery.data ?? null,
    loading: currentQuery.isLoading,
    refetchCurrent: () => currentQuery.refetch(),
    error,
    floatUsd,
    setFloatUsd,
    floatSecondary,
    setFloatSecondary,
    countedUsd,
    setCountedUsd,
    countedSecondary,
    setCountedSecondary,
    leaveUsd,
    setLeaveUsd,
    leaveSecondary,
    setLeaveSecondary,
    notes,
    setNotes,
    open: () => openMutation.mutate(),
    opening: openMutation.isPending,
    close: () => closeMutation.mutate(),
    closing: closeMutation.isPending,
    canClose: leaveOk,
  }
}

export function TillOpenForm({
  till,
  className,
  dense,
}: {
  till: ReturnType<typeof useTill>
  className?: string
  dense?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const money = useMoneySettingsValue()
  const secondary = money.secondary.code

  return (
    <div className={cn('space-y-4', className)}>
      <div>
        <h2 className={cn('font-semibold text-[var(--color-ink)]', dense ? 'text-base' : 'text-lg')}>
          {t('till.openShift')}
        </h2>
        <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
          {till.last?.leftUsd != null ? t('till.openHintFromLast') : t('till.openHint')}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="floatUsd">{t('till.floatUsd')}</Label>
          <Input
            id="floatUsd"
            inputMode="decimal"
            className="font-mono"
            value={till.floatUsd}
            onChange={(e) => till.setFloatUsd(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="floatSecondary">{t('till.floatSecondary', { code: secondary })}</Label>
          <Input
            id="floatSecondary"
            inputMode="decimal"
            className="font-mono"
            value={till.floatSecondary}
            onChange={(e) => till.setFloatSecondary(e.target.value)}
          />
        </div>
      </div>
      <Button type="button" disabled={till.opening} onClick={() => till.open()}>
        {till.opening ? t('common.loading') : t('till.openShift')}
      </Button>
      {till.last?.varianceUsd != null ? (
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t('till.lastVariance')}:{' '}
          <span
            className={cn(
              'font-medium',
              till.last.varianceUsd !== 0 || (till.last.varianceSecondary ?? 0) !== 0
                ? 'text-[var(--color-danger)]'
                : 'text-[var(--color-ink)]',
            )}
          >
            <Money usd={till.last.varianceUsd} className="inline" />
            {' / '}
            {formatNumber(till.last.varianceSecondary ?? 0, locale)} {secondary}
          </span>
        </p>
      ) : null}
      {till.error ? <p className="text-sm text-[var(--color-danger)]">{till.error}</p> : null}
    </div>
  )
}

export function TillCloseForm({
  till,
  className,
  onCancel,
}: {
  till: ReturnType<typeof useTill>
  className?: string
  onCancel?: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const money = useMoneySettingsValue()
  const secondary = money.secondary.code
  const current = till.current

  // Fresh expected (sales/outs) every time close UI opens.
  useEffect(() => {
    void till.refetchCurrent()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount / reopen only
  }, [])

  if (!current) return null

  const previewUsd =
    till.countedUsd === '' ? null : (Number(till.countedUsd) || 0) - current.expectedUsd
  const previewSecondary =
    till.countedSecondary === ''
      ? null
      : (Number(till.countedSecondary) || 0) - current.expectedSecondary
  const skimUsd =
    till.countedUsd === '' || till.leaveUsd === ''
      ? null
      : (Number(till.countedUsd) || 0) - (Number(till.leaveUsd) || 0)
  const skimSecondary =
    till.countedSecondary === '' || till.leaveSecondary === ''
      ? null
      : (Number(till.countedSecondary) || 0) - (Number(till.leaveSecondary) || 0)

  return (
    <div className={cn('space-y-4', className)}>
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-ink)]">{t('till.closeShift')}</h2>
        <p className="mt-1 text-sm text-[var(--color-ink-muted)]">{t('till.closeHint')}</p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t('till.float')}
          usd={current.floatUsd}
          secondary={current.floatSecondary}
          secondaryCode={secondary}
          locale={locale}
        />
        <Stat
          label={t('till.cashSales')}
          usd={current.cashSalesUsd}
          secondary={current.cashSalesSecondary}
          secondaryCode={secondary}
          locale={locale}
        />
        <Stat
          label={t('till.cashOut')}
          usd={current.cashOutUsd}
          secondary={current.cashOutSecondary}
          secondaryCode={secondary}
          locale={locale}
        />
        <Stat
          label={t('till.expected')}
          usd={current.expectedUsd}
          secondary={current.expectedSecondary}
          secondaryCode={secondary}
          locale={locale}
          emphasize
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="countedUsd">{t('till.countedUsd')}</Label>
          <Input
            id="countedUsd"
            inputMode="decimal"
            className="font-mono"
            value={till.countedUsd}
            onChange={(e) => till.setCountedUsd(e.target.value)}
            placeholder={String(current.expectedUsd)}
            autoFocus
          />
        </div>
        <div>
          <Label htmlFor="countedSecondary">{t('till.countedSecondary', { code: secondary })}</Label>
          <Input
            id="countedSecondary"
            inputMode="decimal"
            className="font-mono"
            value={till.countedSecondary}
            onChange={(e) => till.setCountedSecondary(e.target.value)}
            placeholder={String(current.expectedSecondary)}
          />
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs text-[var(--color-ink-muted)]">{t('till.leaveHint')}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="leaveUsd">{t('till.leaveUsd')}</Label>
            <Input
              id="leaveUsd"
              inputMode="decimal"
              className="font-mono"
              value={till.leaveUsd}
              onChange={(e) => till.setLeaveUsd(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="leaveSecondary">{t('till.leaveSecondary', { code: secondary })}</Label>
            <Input
              id="leaveSecondary"
              inputMode="decimal"
              className="font-mono"
              value={till.leaveSecondary}
              onChange={(e) => till.setLeaveSecondary(e.target.value)}
            />
          </div>
        </div>
      </div>

      {skimUsd != null && skimSecondary != null ? (
        <p className="text-xs text-[var(--color-ink-muted)]">
          {t('till.skim')}:{' '}
          <span className="font-medium text-[var(--color-ink)]">
            <Money usd={skimUsd} mode="usd" className="inline" />
            {' / '}
            {formatNumber(skimSecondary, locale)} {secondary}
          </span>
        </p>
      ) : null}

      <div>
        <Label htmlFor="tillNotes">{t('till.notes')}</Label>
        <Input id="tillNotes" value={till.notes} onChange={(e) => till.setNotes(e.target.value)} />
      </div>

      {previewUsd != null && previewSecondary != null ? (
        <div
          className={cn(
            'rounded-[var(--radius-md)] border px-3 py-2.5 text-sm',
            previewUsd !== 0 || previewSecondary !== 0
              ? 'border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10'
              : 'border-[var(--color-line)] bg-[var(--color-accent-soft)]/50',
          )}
        >
          <div className="text-xs text-[var(--color-ink-muted)]">{t('till.variance')}</div>
          <div className="mt-1 font-semibold text-[var(--color-ink)]">
            <Money usd={previewUsd} mode="usd" className="inline" />
            {' / '}
            {formatNumber(previewSecondary, locale)} {secondary}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={till.closing || !till.canClose} onClick={() => till.close()}>
          {till.closing ? t('common.loading') : t('till.confirmClose')}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={till.closing} onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
      {till.error ? <p className="text-sm text-[var(--color-danger)]">{till.error}</p> : null}
    </div>
  )
}

/** Status-only till strip for Money — open/close lives on POS. */
export function TillPanel() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const money = useMoneySettingsValue()
  const secondary = money.secondary.code
  const till = useTill()
  const current = till.current
  const last = till.last

  return (
    <section className="ui-card flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--color-ink)]">{t('till.title')}</h2>
          {till.loading ? (
            <span className="text-xs text-[var(--color-ink-muted)]">{t('common.loading')}</span>
          ) : current ? (
            <span className="rounded-[var(--radius-md)] bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-accent)]">
              {t('till.open')}
            </span>
          ) : (
            <span className="rounded-[var(--radius-md)] border border-[var(--color-line)] px-2 py-0.5 text-xs text-[var(--color-ink-muted)]">
              {t('till.closed')}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
          {current?.openedByName
            ? t('till.openedBy', { name: current.openedByName })
            : last?.varianceUsd != null
              ? (
                  <>
                    {t('till.lastVariance')}:{' '}
                    <span
                      className={cn(
                        'font-medium',
                        last.varianceUsd !== 0 || (last.varianceSecondary ?? 0) !== 0
                          ? 'text-[var(--color-danger)]'
                          : 'text-[var(--color-ink)]',
                      )}
                    >
                      <Money usd={last.varianceUsd} className="inline" />
                      {' / '}
                      {formatNumber(last.varianceSecondary ?? 0, locale)} {secondary}
                    </span>
                  </>
                )
              : t('till.moneyHint')}
        </p>
      </div>
      <Link
        to="/pos"
        className="shrink-0 rounded-[var(--radius-md)] border border-[var(--color-line)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]"
      >
        {current ? t('till.goToPosClose') : t('till.goToPosOpen')}
      </Link>
    </section>
  )
}

function Stat({
  label,
  usd,
  secondary,
  secondaryCode,
  locale,
  emphasize,
}: {
  label: string
  usd: number
  secondary: number
  secondaryCode: string
  locale: string
  emphasize?: boolean
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface-raised)] px-2.5 py-2">
      <div className="text-[0.65rem] text-[var(--color-ink-muted)]">{label}</div>
      <Money
        usd={usd}
        mode="usd"
        className={cn('mt-0.5 block text-sm font-semibold', emphasize && 'text-[var(--color-accent)]')}
      />
      <div className="font-mono text-[0.65rem] text-[var(--color-ink-muted)]">
        {formatNumber(secondary, locale)} {secondaryCode}
      </div>
    </div>
  )
}

/** Live expected summary for the POS header while till is open. */
export function TillOpenStatus({
  shift,
  onCloseClick,
}: {
  shift: TillShift
  onCloseClick: () => void
}) {
  const { t, i18n } = useTranslation()
  const { user, hasPermission } = useAuth()
  const locale = normalizeLocale(i18n.language)
  const money = useMoneySettingsValue()
  const secondary = money.secondary.code
  const canClose = canCloseTillShift(shift, user?.id, hasPermission('settings.manage'))
  const expectedLabel = useMemo(
    () =>
      `${formatNumber(shift.expectedUsd, locale)} USD · ${formatNumber(shift.expectedSecondary, locale)} ${secondary}`,
    [locale, secondary, shift.expectedSecondary, shift.expectedUsd],
  )

  return (
    <div className="flex max-w-full items-center gap-2 rounded-[1rem] border border-[var(--color-line)] bg-[var(--color-surface)]/80 py-1 ps-2.5 pe-1">
      <span className="shrink-0 rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--color-accent)]">
        {t('till.posOpen')}
      </span>
      <div className="hidden min-w-0 flex-col leading-tight sm:flex">
        {shift.openedByName ? (
          <span className="truncate text-[0.65rem] text-[var(--color-ink-muted)]">
            {t('till.openedBy', { name: shift.openedByName })}
          </span>
        ) : null}
        <span className="truncate font-mono text-[0.7rem] text-[var(--color-ink)]" title={t('till.expected')}>
          {t('till.expected')}: {expectedLabel}
        </span>
      </div>
      {canClose ? (
        <Button type="button" size="sm" variant="secondary" className="ms-0.5 shrink-0" onClick={onCloseClick}>
          {t('till.closeShift')}
        </Button>
      ) : (
        <span className="px-2 text-xs text-[var(--color-ink-muted)]">{t('till.notOwnerHint')}</span>
      )}
    </div>
  )
}

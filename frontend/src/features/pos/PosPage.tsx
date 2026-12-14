import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Banknote,
  ChevronUp,
  Minus,
  Plus,
  ScanBarcode,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { CurrencyToggle } from '@/components/ui/currency-toggle'
import { Input } from '@/components/ui/input'
import { InputWithIcon } from '@/components/ui/input-with-icon'
import { Label } from '@/components/ui/label'
import { Money } from '@/components/ui/money'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { Select } from '@/components/ui/select'
import {
  TillCloseForm,
  TillOpenForm,
  TillOpenStatus,
  invalidateTill,
  useTill,
} from '@/features/money/TillPanel'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { useMediaQuery } from '@/hooks/use-media-query'
import { formatNumber, normalizeLocale } from '@/i18n/locale'
import { ApiError, api } from '@/lib/api'
import { toSecondary, toUsd } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { CurrencyCode } from '@/types/fx'
import type { PagedResult } from '@/types/paging'
import type { Product } from '@/types/products'
import {
  cartTotalsForPayIn,
  isInsufficientStock,
  lineTotal,
  upsertCartLine,
  type CartLine,
} from './cart'

type Customer = { id: string; name: string; balance: number }

export function PosPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const money = useMoneySettingsValue()
  const scanRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [lines, setLines] = useState<CartLine[]>([])
  const [discount, setDiscount] = useState('0')
  const [cashPaid, setCashPaid] = useState('')
  const [cashCurrency, setCashCurrency] = useState<CurrencyCode>('USD')
  const [chargeAccount, setChargeAccount] = useState(false)
  const [customerId, setCustomerId] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [closingTill, setClosingTill] = useState(false)
  const [flashId, setFlashId] = useState<string | null>(null)
  const [paymentCustomerId, setPaymentCustomerId] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentCurrency, setPaymentCurrency] = useState<CurrencyCode>('USD')
  const sheetTitleId = useId()
  const queryClient = useQueryClient()
  const checkoutKeyRef = useRef(crypto.randomUUID())
  const till = useTill({ refetchInterval: 30_000 })
  const tillOpen = Boolean(till.current)

  // New cart attempt → new key. Retries of the same attempt keep the key.
  useEffect(() => {
    checkoutKeyRef.current = crypto.randomUUID()
  }, [lines, discount, customerId, chargeAccount, cashCurrency])

  const productsQuery = useQuery({
    queryKey: ['pos-products', query],
    queryFn: () =>
      api<PagedResult<Product>>(`/api/products?q=${encodeURIComponent(query)}&pageSize=40`),
    enabled: tillOpen && !closingTill,
  })

  const customersQuery = useQuery({
    queryKey: ['pos-customers'],
    queryFn: () => api<PagedResult<Customer>>('/api/customers?pageSize=100'),
    enabled: tillOpen && !closingTill,
  })

  const paymentMutation = useMutation({
    mutationFn: ({
      customerId: payCustomerId,
      amount,
      currency,
    }: {
      customerId: string
      amount: string
      currency: CurrencyCode
    }) =>
      api(`/api/customers/${payCustomerId}/payments`, {
        method: 'POST',
        body: { amount: Number(amount), currency, notes: null },
      }),
    onSuccess: async () => {
      setPaymentAmount('')
      setPaymentCurrency('USD')
      setError(null)
      setMessage(t('customers.paymentRecorded'))
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pos-customers'] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['customer'] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        invalidateTill(queryClient),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  function onRecordPayment(e: FormEvent, close: () => void) {
    e.preventDefault()
    paymentMutation.mutate(
      { customerId: paymentCustomerId, amount: paymentAmount, currency: paymentCurrency },
      { onSuccess: () => close() },
    )
  }

  useEffect(() => {
    if (tillOpen && !closingTill) scanRef.current?.focus()
  }, [tillOpen, closingTill])

  // Prefer the cart customer when recording a payment
  useEffect(() => {
    if (customerId) setPaymentCustomerId(customerId)
  }, [customerId])

  useEffect(() => {
    if (!till.current) {
      setClosingTill(false)
      setLines([])
      setDiscount('0')
      setCashPaid('')
      setCustomerId('')
      setChargeAccount(false)
      setCartOpen(false)
    }
  }, [till.current])

  useEffect(() => {
    if (!message && !error) return
    const id = window.setTimeout(() => {
      setMessage(null)
      setError(null)
    }, 2200)
    return () => window.clearTimeout(id)
  }, [message, error])

  useEffect(() => {
    if (!flashId) return
    const id = window.setTimeout(() => setFlashId(null), 420)
    return () => window.clearTimeout(id)
  }, [flashId])

  const { subtotalUsd: subtotal, discountUsd, totalUsd: total, totalPayIn } = cartTotalsForPayIn(
    lines,
    Number(discount) || 0,
    cashCurrency,
    money.sellRate,
    money.secondary,
  )
  const itemCount = lines.reduce((n, l) => n + (l.soldBy === 'piece' ? l.quantityDisplay : 1), 0)

  function bumpLine(productId: string) {
    setFlashId(productId)
  }

  async function addByBarcode(code: string) {
    const trimmed = code.trim()
    if (!trimmed) return
    try {
      const product = await api<Product>(`/api/products/barcode/${encodeURIComponent(trimmed)}`)
      const qty = product.soldBy === 'piece' ? 1 : 0.1
      setLines((prev) => upsertCartLine(prev, product, qty))
      bumpLine(product.id)
      setMessage(t('pos.added', { name: product.name }))
      setError(null)
      setQuery('')
    } catch {
      setError(t('pos.barcodeMissing', { code: trimmed }))
    }
  }

  function onScanKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      void addByBarcode(query)
    }
  }

  function addProduct(product: Product) {
    const qty = product.soldBy === 'piece' ? 1 : 0.1
    setLines((prev) => upsertCartLine(prev, product, qty))
    bumpLine(product.id)
    setMessage(t('pos.added', { name: product.name }))
    scanRef.current?.focus()
  }

  function setQty(productId: string, quantityDisplay: number) {
    if (quantityDisplay <= 0) {
      setLines((prev) => prev.filter((l) => l.productId !== productId))
      return
    }
    setLines((prev) =>
      prev.map((l) => (l.productId === productId ? { ...l, quantityDisplay } : l)),
    )
  }

  function stepQty(line: CartLine, dir: -1 | 1) {
    const step = line.soldBy === 'piece' ? 1 : 0.1
    setQty(line.productId, Math.round((line.quantityDisplay + dir * step) * 1000) / 1000)
  }

  const checkoutMutation = useMutation({
    mutationFn: () => {
      const paid = chargeAccount ? Number(cashPaid) || 0 : totalPayIn
      return api('/api/sales/checkout', {
        method: 'POST',
        body: {
          customerId: customerId || null,
          discountAmount: discountUsd,
          cashPaid: paid,
          cashCurrency,
          chargeAccount,
          notes: null,
          idempotencyKey: checkoutKeyRef.current,
          items: lines.map((l) => ({
            productId: l.productId,
            quantityDisplay: l.quantityDisplay,
            unitPrice: l.unitPrice,
          })),
        },
      })
    },
    onSuccess: () => {
      checkoutKeyRef.current = crypto.randomUUID()
      setLines([])
      setDiscount('0')
      setCashPaid('')
      setCashCurrency('USD')
      setChargeAccount(false)
      setCustomerId('')
      setCartOpen(false)
      setMessage(t('pos.saleCompleted'))
      setError(null)
      setSubmitting(false)
      invalidateTill(queryClient)
      scanRef.current?.focus()
    },
    onError: async (err: Error) => {
      setSubmitting(false)
      // Offline: sale is queued with the same idempotency key — clear cart like success.
      if (err instanceof ApiError && err.code === 'offline_queued') {
        checkoutKeyRef.current = crypto.randomUUID()
        setLines([])
        setDiscount('0')
        setCashPaid('')
        setCashCurrency('USD')
        setChargeAccount(false)
        setCustomerId('')
        setCartOpen(false)
        setMessage(t('offline.saleQueued'))
        setError(null)
        scanRef.current?.focus()
        return
      }
      // Keep checkoutKeyRef so a retry reuses the same key.
      const { data: tillNow } = await till.refetchCurrent()
      if (!tillNow) {
        setError(t('till.alreadyClosed'))
        setClosingTill(false)
        return
      }
      setError(err.message || t('common.error'))
    },
  })

  // Close UI may still be open after a lost close response — drop it once till is gone.
  useEffect(() => {
    if (closingTill && !till.current && !till.loading) setClosingTill(false)
  }, [closingTill, till.current, till.loading])

  function onCheckout(e?: FormEvent) {
    e?.preventDefault()
    if (lines.length === 0 || submitting) return
    setSubmitting(true)
    checkoutMutation.mutate()
  }

  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault()
        scanRef.current?.focus()
      }
      if (e.key === 'F9') {
        e.preventDefault()
        onCheckout()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (!cartOpen) return
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') setCartOpen(false)
    }
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [cartOpen])

  const searchField = (
    <InputWithIcon
      ref={scanRef}
      icon={ScanBarcode}
      className="min-h-11 font-mono lg:min-h-11"
      inputMode="search"
      enterKeyHint="done"
      autoComplete="off"
      placeholder={t('pos.scanOrSearch')}
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      onKeyDown={onScanKeyDown}
      trailing={
        query ? (
          <button
            type="button"
            className="inline-grid size-8 place-items-center rounded-full text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)] hover:text-[var(--color-ink)]"
            aria-label={t('common.close')}
            onClick={() => {
              setQuery('')
              scanRef.current?.focus()
            }}
          >
            <X className="size-4" />
          </button>
        ) : null
      }
    />
  )

  const productGrid = (
    <div className="ui-pos-grid grid flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto overscroll-contain p-2.5 sm:gap-3 sm:p-4 md:grid-cols-3 xl:grid-cols-4">
      {(productsQuery.data?.items ?? []).map((p) => {
        const inCart = lines.find((l) => l.productId === p.id)
        const overStock = inCart
          ? isInsufficientStock({ ...inCart, stockOnHandDisplay: p.quantityOnHandDisplay })
          : false
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => addProduct(p)}
            className={cn(
              'ui-pos-tile relative flex min-h-[4.75rem] flex-col rounded-[var(--radius-lg)] border bg-[var(--color-surface-raised)] px-2.5 py-2.5 text-start shadow-[var(--shadow-soft)] transition-[border-color,box-shadow,transform,background-color] active:scale-[0.98] sm:min-h-[5.5rem] sm:px-3.5 sm:py-3.5 sm:hover:-translate-y-0.5',
              overStock
                ? 'border-[var(--color-danger)]/55 bg-[var(--color-danger)]/10'
                : inCart
                  ? 'border-[var(--color-accent)]/45 bg-[var(--color-accent-soft)]/50'
                  : 'border-[var(--color-line)] hover:border-[var(--color-secondary-strong)] hover:shadow-[var(--shadow-lift)]',
              flashId === p.id && 'ui-pos-tile-flash',
            )}
          >
            {inCart ? (
              <span
                className={cn(
                  'absolute end-1.5 top-1.5 grid min-w-5 place-items-center rounded-full px-1.5 text-[0.65rem] font-semibold',
                  overStock
                    ? 'bg-[var(--color-danger)] text-white'
                    : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]',
                )}
              >
                {inCart.soldBy === 'piece' ? inCart.quantityDisplay : '•'}
              </span>
            ) : null}
            <div
              className={cn(
                'line-clamp-2 pe-5 text-[0.82rem] font-semibold leading-snug sm:text-sm',
                overStock && 'text-[var(--color-danger)]',
              )}
            >
              {p.name}
            </div>
            <div className="mt-0.5 font-mono text-[0.65rem] text-[var(--color-ink-muted)] sm:text-xs">
              {p.sku}
            </div>
            <div
              className={cn(
                'mt-auto pt-1.5 font-mono text-sm font-semibold sm:pt-2.5 sm:text-[0.95rem]',
                overStock ? 'text-[var(--color-danger)]' : 'text-[var(--color-accent)]',
              )}
            >
              {p.sellingPrice.toFixed(2)}
            </div>
          </button>
        )
      })}
      {(productsQuery.data?.items?.length ?? 0) === 0 && !productsQuery.isLoading ? (
        <p className="col-span-full px-2 py-8 text-center text-sm text-[var(--color-ink-muted)]">
          {t('common.noResults')}
        </p>
      ) : null}
    </div>
  )

  const cartLines = (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {lines.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-[var(--color-ink-muted)]">{t('pos.cartEmpty')}</p>
      ) : (
        <ul>
          {lines.map((line) => {
            const overStock = isInsufficientStock(line)
            return (
              <li
                key={line.productId}
                className={cn(
                  'border-b border-[var(--color-line)] px-3 py-3 sm:px-4 sm:py-3.5',
                  overStock && 'bg-[var(--color-danger)]/8',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className={cn(
                        'truncate text-sm font-semibold',
                        overStock && 'text-[var(--color-danger)]',
                      )}
                    >
                      {line.name}
                    </div>
                    <div className="font-mono text-xs text-[var(--color-ink-muted)]">
                      {line.sku} · {line.unitPrice.toFixed(2)}
                    </div>
                    {overStock ? (
                      <div className="mt-0.5 text-xs font-medium text-[var(--color-danger)]">
                        {t('pos.insufficientStock', {
                          have: line.stockOnHandDisplay,
                          unit: line.displayUnit,
                        })}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="inline-grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-danger)] hover:bg-[var(--color-accent-soft)]"
                    aria-label={t('pos.remove')}
                    onClick={() => setLines((prev) => prev.filter((l) => l.productId !== line.productId))}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div
                    className={cn(
                      'inline-flex items-center rounded-[var(--radius-md)] border bg-[var(--color-surface)]',
                      overStock
                        ? 'border-[var(--color-danger)]/50'
                        : 'border-[var(--color-line-strong)]',
                    )}
                  >
                    <button
                      type="button"
                      className="inline-grid size-10 place-items-center text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]"
                      aria-label="−"
                      onClick={() => stepQty(line, -1)}
                    >
                      <Minus className="size-4" />
                    </button>
                    <Input
                      className={cn(
                        'h-10 w-16 border-0 bg-transparent text-center font-mono shadow-none focus-visible:ring-0',
                        overStock && 'text-[var(--color-danger)]',
                      )}
                      inputMode="decimal"
                      value={String(line.quantityDisplay)}
                      onChange={(e) => {
                        const qty = Number(e.target.value)
                        if (Number.isNaN(qty)) return
                        setQty(line.productId, qty)
                      }}
                    />
                    <button
                      type="button"
                      className="inline-grid size-10 place-items-center text-[var(--color-ink)] hover:bg-[var(--color-accent-soft)]"
                      aria-label={t('common.add')}
                      onClick={() => stepQty(line, 1)}
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                  <span className="text-xs text-[var(--color-ink-muted)]">{line.displayUnit}</span>
                  <span
                    className={cn(
                      'font-mono text-sm font-semibold',
                      overStock && 'text-[var(--color-danger)]',
                    )}
                  >
                    {lineTotal(line).toFixed(2)}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const secSym =
    locale === 'ar' && money.secondary.symbolAr
      ? money.secondary.symbolAr
      : money.secondary.symbol
  const rateFormatted = formatNumber(money.sellRate, locale, { maximumFractionDigits: 0 })
  const rateHint = t('fx.currentSell', {
    rate: rateFormatted,
    symbol: secSym,
  })
  const rateBesidePayIn = `1 USD · ${rateFormatted} ${secSym}`

  const payInLabel = cashCurrency === money.secondary.code ? secSym : t('fx.usd')
  const payInDecimals =
    cashCurrency === money.secondary.code ? money.secondary.decimals : money.base.decimals

  function onPayInChange(next: CurrencyCode) {
    const raw = Number(discount) || 0
    if (raw > 0 && next !== cashCurrency) {
      const asUsd = toUsd(raw, cashCurrency, money.sellRate, money.secondary.code)
      const converted =
        next === money.secondary.code
          ? toSecondary(asUsd, money.sellRate, money.secondary)
          : Math.round((asUsd + Number.EPSILON) * 100) / 100
      setDiscount(String(converted))
    }
    setCashCurrency(next)
  }

  const checkoutFields = (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-[var(--color-ink-muted)]">
        {t('pos.customer')}
        <Select
          className="mt-1"
          size="sm"
          value={customerId}
          onChange={setCustomerId}
          options={[
            { value: '', label: t('pos.walkIn') },
            ...(customersQuery.data?.items ?? []).map((c) => ({
              value: c.id,
              label: c.name,
            })),
          ]}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-medium text-[var(--color-ink-muted)]">
          {t('pos.discount')} ({payInLabel})
          <Input
            className="mt-1 h-9 min-h-9 font-mono"
            inputMode={payInDecimals > 0 ? 'decimal' : 'numeric'}
            pattern={payInDecimals > 0 ? '[0-9]*[.]?[0-9]*' : '[0-9]*'}
            value={discount}
            onChange={(e) => setDiscount(sanitizeMoneyInput(e.target.value, payInDecimals))}
          />
        </label>
        <div className="flex flex-col justify-end gap-1">
          <div className="flex items-baseline justify-between gap-1">
            <span className="text-xs font-medium text-[var(--color-ink-muted)]">{t('fx.payIn')}</span>
            <span
              className="truncate text-[0.65rem] tabular-nums text-[var(--color-ink-muted)]"
              title={rateHint}
            >
              {rateBesidePayIn}
            </span>
          </div>
          <CurrencyToggle
            value={cashCurrency}
            onChange={onPayInChange}
            className="h-9 w-full justify-stretch [&>button]:min-h-8 [&>button]:flex-1"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs text-[var(--color-ink)]">
        <input
          type="checkbox"
          className="size-4 accent-[var(--color-accent)]"
          checked={chargeAccount}
          onChange={(e) => setChargeAccount(e.target.checked)}
        />
        {t('pos.chargeAccount')}
      </label>

      {chargeAccount ? (
        <label className="block text-xs font-medium text-[var(--color-ink-muted)]">
          {t('pos.cashNow')} ({payInLabel})
          <Input
            className="mt-1 h-9 min-h-9 font-mono"
            inputMode={payInDecimals > 0 ? 'decimal' : 'numeric'}
            pattern={payInDecimals > 0 ? '[0-9]*[.]?[0-9]*' : '[0-9]*'}
            value={cashPaid}
            onChange={(e) => setCashPaid(sanitizeMoneyInput(e.target.value, payInDecimals))}
          />
        </label>
      ) : null}

      <div className="space-y-0.5 border-t border-[var(--color-line)] pt-2">
        {discountUsd > 0 ? (
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-ink-muted)]">
            <span>{t('common.subtotal')}</span>
            <Money usd={subtotal} />
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2 text-sm font-semibold text-[var(--color-ink)]">
          <span>{t('common.total')}</span>
          <Money usd={total} className="font-semibold text-[var(--color-ink)]" />
        </div>
      </div>
    </div>
  )

  const toast =
    message || error ? (
      <div
        className={cn(
          'pointer-events-none absolute inset-x-3 top-2 z-20 rounded-[var(--radius-md)] px-3 py-2 text-center text-sm shadow-[var(--shadow-lift)] lg:inset-x-auto lg:end-4 lg:top-3 lg:max-w-sm lg:text-end',
          error
            ? 'bg-[var(--color-danger)] text-white'
            : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]',
        )}
        role="status"
      >
        {error ?? message}
      </div>
    ) : null

  if (till.loading) {
    return (
      <div className="grid h-full place-items-center p-6 text-sm text-[var(--color-ink-muted)]">
        {t('common.loading')}
      </div>
    )
  }

  if (!tillOpen) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center overflow-y-auto p-4">
        <div className="ui-card w-full max-w-md p-5 sm:p-6">
          <TillOpenForm till={till} />
        </div>
      </div>
    )
  }

  if (closingTill && till.current) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center overflow-y-auto p-4">
        <div className="ui-card w-full max-w-lg p-5 sm:p-6">
          <TillCloseForm
            till={till}
            onCancel={() => setClosingTill(false)}
          />
        </div>
      </div>
    )
  }

  const tillStatus = till.current ? (
    <TillOpenStatus
      shift={till.current}
      onCloseClick={() => {
        setCartOpen(false)
        setClosingTill(true)
      }}
    />
  ) : null

  const recordPaymentButton = (
    <QuickAddPopover icon={Wallet} label={t('customers.recordPayment')} align="start">
      {({ close }) => (
        <form onSubmit={(e) => onRecordPayment(e, close)} className="space-y-3">
          <div>
            <Label htmlFor="pos-pay-cust">{t('nav.customers')}</Label>
            <Select
              id="pos-pay-cust"
              required
              value={paymentCustomerId}
              onChange={setPaymentCustomerId}
              options={[
                { value: '', label: t('common.select') },
                ...(customersQuery.data?.items ?? []).map((c) => ({
                  value: c.id,
                  label: c.name,
                })),
              ]}
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="pos-pay-amt">{t('customers.amount')}</Label>
            <CurrencyToggle value={paymentCurrency} onChange={setPaymentCurrency} />
          </div>
          <Input
            id="pos-pay-amt"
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
  )

  /* —— Mobile: catalog + dock + sheet —— */
  if (!isDesktop) {
    return (
      <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-[var(--color-canvas)]">
        {toast}
        <div className="shrink-0 border-b border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2">
          <div className="mb-2 flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            {recordPaymentButton}
            {tillStatus ? (
              <>
                <span className="hidden h-6 w-px bg-[var(--color-line-strong)] sm:block" aria-hidden />
                {tillStatus}
              </>
            ) : null}
          </div>
          {searchField}
        </div>

        {productGrid}

        <div className="shrink-0 border-t border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2">
          <button
            type="button"
            className="ui-pos-dock flex w-full items-center gap-3 rounded-[1.1rem] bg-[var(--color-accent)] px-3.5 py-2.5 text-start text-[var(--color-on-accent)] shadow-[var(--shadow-lift)] active:scale-[0.99]"
            onClick={() => setCartOpen(true)}
            aria-expanded={cartOpen}
            aria-controls="pos-cart-sheet"
          >
            <span className="relative inline-grid size-10 shrink-0 place-items-center rounded-full bg-white/15">
              <ShoppingCart className="size-5" aria-hidden />
              {lines.length > 0 ? (
                <span className="absolute -end-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-[var(--color-surface)] px-1 text-[0.65rem] font-bold text-[var(--color-accent)]">
                  {lines.length}
                </span>
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {lines.length === 0
                  ? t('pos.cart')
                  : t('pos.itemsCount', { count: Math.round(itemCount) })}
              </span>
              <span className="block text-xs text-white/75">
                {lines.length === 0 ? t('pos.tapToReview') : t('pos.viewCart')}
              </span>
            </span>
            <span className="shrink-0 text-end">
              <Money usd={total} className="block text-sm font-semibold" />
              <ChevronUp className="ms-auto size-4 opacity-80" aria-hidden />
            </span>
          </button>
        </div>

        {cartOpen ? (
          <div className="fixed inset-0 z-50 flex flex-col justify-end" id="pos-cart-sheet">
            <button
              type="button"
              className="absolute inset-0 bg-[rgb(42_26_20_/45%)]"
              aria-label={t('common.close')}
              onClick={() => setCartOpen(false)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby={sheetTitleId}
              className="ui-pos-sheet relative flex max-h-[min(88dvh,40rem)] flex-col overflow-hidden rounded-t-[1.35rem] bg-[var(--color-surface)] shadow-[var(--shadow-lift)]"
            >
              <div className="flex shrink-0 flex-col border-b border-[var(--color-line)] px-4 pb-3 pt-2">
                <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[var(--color-line-strong)]" aria-hidden />
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 id={sheetTitleId} className="text-base font-semibold tracking-tight">
                      {t('pos.cart')}
                    </h2>
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      {t('common.subtotal')} · <Money usd={subtotal} />
                    </p>
                  </div>
                  <button
                    type="button"
                    className="inline-grid size-10 place-items-center rounded-full text-[var(--color-ink-muted)] hover:bg-[var(--color-accent-soft)]"
                    aria-label={t('common.close')}
                    onClick={() => setCartOpen(false)}
                  >
                    <X className="size-5" />
                  </button>
                </div>
              </div>

              {cartLines}

              <form
                onSubmit={onCheckout}
                className="shrink-0 space-y-2 border-t border-[var(--color-line)] bg-[var(--color-accent-soft)]/35 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
              >
                {checkoutFields}
                <Button type="submit" className="w-full" size="md" disabled={lines.length === 0 || submitting}>
                  {!submitting ? <Banknote className="size-4" aria-hidden /> : null}
                  {submitting ? t('common.loading') : t('pos.pay')}
                </Button>
              </form>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  /* —— Desktop: catalog | cart —— */
  return (
    <div className="relative flex h-full min-h-0 flex-col gap-3 p-3 lg:flex-row lg:overflow-hidden">
      {toast}
      <section className="ui-card relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-[var(--color-line)] bg-[var(--color-secondary)]/35 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-semibold tracking-tight">{t('nav.pos')}</h1>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
              {recordPaymentButton}
              {tillStatus ? (
                <>
                  <span className="hidden h-7 w-px bg-[var(--color-line-strong)] sm:block" aria-hidden />
                  {tillStatus}
                </>
              ) : null}
            </div>
          </div>
          <div className="mt-3">{searchField}</div>
        </div>
        {productGrid}
      </section>

      <aside className="ui-card flex w-full min-h-0 flex-col overflow-hidden lg:w-[min(380px,36vw)] lg:shrink-0">
        <div className="shrink-0 border-b border-[var(--color-line)] bg-[var(--color-secondary)]/35 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-tight">
            <ShoppingCart className="size-4 opacity-80" aria-hidden />
            {t('pos.cart')}
            {lines.length > 0 ? (
              <span className="rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-accent)]">
                {lines.length}
              </span>
            ) : null}
          </div>
        </div>
        {cartLines}
        <form
          onSubmit={onCheckout}
          className="shrink-0 space-y-2 border-t border-[var(--color-line)] bg-[var(--color-accent-soft)]/40 px-3 py-3"
        >
          {checkoutFields}
          <Button type="submit" className="w-full" size="md" disabled={lines.length === 0 || submitting}>
            {!submitting ? <Banknote className="size-4" aria-hidden /> : null}
            {submitting ? t('common.loading') : t('pos.completeSale')}
          </Button>
        </form>
      </aside>
    </div>
  )
}

/** Digits only; optional single decimal limited to `decimals` places. */
function sanitizeMoneyInput(raw: string, decimals: number): string {
  const cleaned = raw.replace(/[^\d.]/g, '')
  if (decimals <= 0) return cleaned.replace(/\./g, '')
  const dot = cleaned.indexOf('.')
  if (dot < 0) return cleaned
  const whole = cleaned.slice(0, dot).replace(/\./g, '')
  const frac = cleaned
    .slice(dot + 1)
    .replace(/\./g, '')
    .slice(0, decimals)
  return `${whole}.${frac}`
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { CurrencyToggle } from '@/components/ui/currency-toggle'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Money } from '@/components/ui/money'
import { Select } from '@/components/ui/select'
import { api } from '@/lib/api'
import type { CurrencyCode } from '@/types/fx'
import type { PagedResult, Product } from '@/types/products'

type Supplier = { id: string; name: string }

export function PurchaseCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [supplierId, setSupplierId] = useState('')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('1')
  const [unitCost, setUnitCost] = useState('0')
  const [amountPaid, setAmountPaid] = useState('0')
  const [paymentCurrency, setPaymentCurrency] = useState<CurrencyCode>('USD')
  const [invoiceNumber, setInvoiceNumber] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const lineTotal = (Number(qty) || 0) * (Number(unitCost) || 0)

  const suppliersQuery = useQuery({
    queryKey: ['suppliers-active'],
    queryFn: () => api<PagedResult<Supplier>>('/api/suppliers?activeOnly=true&pageSize=200'),
  })
  const productsQuery = useQuery({
    queryKey: ['products-purchase'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200'),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      api('/api/purchases', {
        method: 'POST',
        body: {
          supplierId,
          invoiceNumber: invoiceNumber || null,
          notes: notes || null,
          idempotencyKey: crypto.randomUUID(),
          amountPaid: Number(amountPaid),
          paymentCurrency,
          items: [{ productId, quantityDisplay: Number(qty), unitCost: Number(unitCost) }],
        },
      }),
    onSuccess: async () => {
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
      navigate('/purchases')
    },
    onError: (err: Error) => setError(err.message),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    createMutation.mutate()
  }

  return (
    <div className="ui-scroll-page">
      <PageHeader title={t('purchases.createTitle')} subtitle={t('purchases.createSubtitle')} backTo="/purchases" />
      <form onSubmit={onSubmit} className="ui-card mt-4 max-w-2xl space-y-3 p-4 sm:p-5">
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="qty">{t('common.quantity')}</Label>
            <Input id="qty" required value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="cost">{t('purchases.unitCost')}</Label>
            <Input id="cost" required value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="invoice">{t('purchases.invoice')}</Label>
            <Input id="invoice" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="paid">{t('purchases.amountPaid')}</Label>
              <CurrencyToggle value={paymentCurrency} onChange={setPaymentCurrency} />
            </div>
            <Input
              id="paid"
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              className="mt-1.5 font-mono"
            />
          </div>
        </div>
        <p className="text-sm text-[var(--color-ink-muted)]">
          {t('common.total')}: <Money usd={lineTotal} side="buy" />
        </p>
        <div>
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" disabled={createMutation.isPending}>
            {t('purchases.receive')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/purchases')}>
            {t('common.cancel')}
          </Button>
          {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
        </div>
      </form>
    </div>
  )
}

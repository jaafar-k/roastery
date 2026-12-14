import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { api } from '@/lib/api'
import type { PagedResult, Product } from '@/types/products'

export function InventoryAdjustPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('')
  const [unitCost, setUnitCost] = useState('')
  const [movementType, setMovementType] = useState('opening')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const productsQuery = useQuery({
    queryKey: ['products-for-adjust'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200&activeOnly=true'),
  })

  const adjustMutation = useMutation({
    mutationFn: () =>
      api('/api/inventory/adjustments', {
        method: 'POST',
        body: {
          productId,
          quantityDeltaDisplay: Number(qty),
          unitCost: unitCost === '' ? null : Number(unitCost),
          movementType,
          notes: notes || null,
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory-levels'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ])
      navigate('/inventory')
    },
    onError: (err: Error) => setError(err.message),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    adjustMutation.mutate()
  }

  return (
    <div className="ui-scroll-page">
      <PageHeader
        title={t('inventory.adjustTitle')}
        subtitle={t('inventory.adjustSubtitle')}
        backTo="/inventory"
      />
      <form onSubmit={onSubmit} className="ui-card mt-4 max-w-xl space-y-3 p-4 sm:p-5">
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
        <div>
          <Label htmlFor="unitCost">{t('inventory.unitCost')}</Label>
          <Input
            id="unitCost"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder={t('common.optional')}
          />
        </div>
        <div>
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" disabled={adjustMutation.isPending}>
            {t('inventory.post')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/inventory')}>
            {t('common.cancel')}
          </Button>
          {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
        </div>
      </form>
    </div>
  )
}

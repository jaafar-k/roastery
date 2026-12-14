import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader, ToolbarFilterSelect } from '@/components/ui/list-page-header'
import { formatDateTime, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'

type StockMovement = {
  id: string
  productId: string
  productName: string
  productSku: string
  movementType: string
  quantityDeltaDisplay: number
  quantityAfterDisplay: number
  unitCost: number
  notes: string | null
  createdAt: string
  displayUnit: string
}

const MOVEMENT_TYPES = [
  'opening',
  'adjustment',
  'waste',
  'purchase',
  'sale',
  'sale_reversal',
  'production_in',
  'production_out',
  'return_in',
  'return_out',
] as const

export function StockMovementsPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  const movementsQuery = useQuery({
    queryKey: ['inventory-movements'],
    queryFn: () => api<StockMovement[]>('/api/inventory/movements?limit=200'),
  })

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (movementsQuery.data ?? []).filter((m) => {
      if (typeFilter && m.movementType !== typeFilter) return false
      if (!q) return true
      return (
        m.productName.toLowerCase().includes(q) ||
        m.productSku.toLowerCase().includes(q) ||
        (m.notes?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [movementsQuery.data, search, typeFilter])

  function movementTypeLabel(type: string) {
    return t(`inventory.movementTypes.${type}`, { defaultValue: type })
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.stockMovements')}
        subtitle={t('inventory.movementsSubtitle')}
        search={{ value: search, onChange: setSearch }}
        filters={
          <ToolbarFilterSelect
            id="movement-type"
            label={t('inventory.type')}
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: '', label: t('common.filterAll') },
              ...MOVEMENT_TYPES.map((type) => ({
                value: type,
                label: movementTypeLabel(type),
              })),
            ]}
          />
        }
        filtersActive={Boolean(typeFilter)}
        count={rows.length}
      />

      {movementsQuery.isLoading ? (
        <ListEmpty>{t('common.loading')}</ListEmpty>
      ) : rows.length === 0 ? (
        <ListEmpty>{t('inventory.movementsEmpty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((m) => (
            <ListCard
              key={m.id}
              title={m.productName}
              subtitle={`${m.productSku} · ${movementTypeLabel(m.movementType)}`}
              trailing={`${m.quantityDeltaDisplay > 0 ? '+' : ''}${m.quantityDeltaDisplay} ${m.displayUnit}`}
            >
              <ListCardMeta label={t('common.date')} value={formatDateTime(m.createdAt, locale)} />
              <ListCardMeta
                label={t('inventory.after')}
                value={`${m.quantityAfterDisplay} ${m.displayUnit}`}
              />
              {m.notes ? <ListCardMeta label={t('common.notes')} value={m.notes} /> : null}
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <tr>
              <th className="px-3 font-medium">{t('common.date')}</th>
              <th className="px-3 font-medium">{t('inventory.product')}</th>
              <th className="px-3 font-medium">{t('inventory.type')}</th>
              <th className="px-3 font-medium">{t('inventory.qty')}</th>
              <th className="px-3 font-medium">{t('inventory.after')}</th>
              <th className="px-3 font-medium">{t('common.notes')}</th>
            </tr>
          </thead>
          <tbody>
            {movementsQuery.isLoading ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('common.loading')}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={6}>
                  {t('inventory.movementsEmpty')}
                </td>
              </tr>
            ) : (
              rows.map((m) => (
                <tr key={m.id} className="border-b border-[var(--color-line)] last:border-0">
                  <td className="px-3 py-1.5 font-mono text-xs">{formatDateTime(m.createdAt, locale)}</td>
                  <td className="px-3 py-1.5">
                    <div className="font-medium">{m.productName}</div>
                    <div className="text-xs text-[var(--color-ink-muted)]">{m.productSku}</div>
                  </td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">
                    {movementTypeLabel(m.movementType)}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {m.quantityDeltaDisplay > 0 ? '+' : ''}
                    {m.quantityDeltaDisplay} {m.displayUnit}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-xs">
                    {m.quantityAfterDisplay} {m.displayUnit}
                  </td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">{m.notes ?? '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>
    </div>
  )
}

import { useTranslation } from 'react-i18next'
import { CurrencyToggle } from '@/components/ui/currency-toggle'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Money } from '@/components/ui/money'
import { Select } from '@/components/ui/select'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { sellingPriceToUsd, retargetPriceCurrency, type ProductForm } from './product-form'
import type { ProductCategory } from '@/types/products'

type Props = {
  form: ProductForm
  setForm: (next: ProductForm) => void
  idPrefix: string
  categories: ProductCategory[]
  mode?: 'full' | 'quick'
}

export function ProductFormFields({ form, setForm, idPrefix, categories, mode = 'full' }: Props) {
  const { t } = useTranslation()
  const money = useMoneySettingsValue()
  const quick = mode === 'quick'
  const priceUsd = sellingPriceToUsd(form, money)
  const priceStep =
    form.priceCurrency === money.secondary.code
      ? money.secondary.decimals === 0
        ? '1'
        : String(10 ** -money.secondary.decimals)
      : '0.01'

  return (
    <div className={quick ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'}>
      <div>
        <Label htmlFor={`${idPrefix}-sku`}>{t('products.sku')}</Label>
        <Input
          id={`${idPrefix}-sku`}
          required
          value={form.sku}
          onChange={(e) => setForm({ ...form, sku: e.target.value })}
        />
      </div>
      {!quick ? (
        <div>
          <Label htmlFor={`${idPrefix}-barcode`}>{t('products.barcode')}</Label>
          <Input
            id={`${idPrefix}-barcode`}
            value={form.barcode}
            onChange={(e) => setForm({ ...form, barcode: e.target.value })}
          />
        </div>
      ) : null}
      <div className={quick ? undefined : 'sm:col-span-2'}>
        <Label htmlFor={`${idPrefix}-name`}>{t('common.name')}</Label>
        <Input
          id={`${idPrefix}-name`}
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
      </div>
      <div>
        <Label htmlFor={`${idPrefix}-kind`}>{t('products.kind')}</Label>
        <Select
          id={`${idPrefix}-kind`}
          value={form.kind}
          onChange={(v) => setForm({ ...form, kind: v as ProductForm['kind'] })}
          options={[
            { value: 'raw_material', label: t('products.kinds.raw_material') },
            { value: 'finished', label: t('products.kinds.finished') },
            { value: 'merchandise', label: t('products.kinds.merchandise') },
          ]}
        />
      </div>
      {!quick ? (
        <>
          <div>
            <Label htmlFor={`${idPrefix}-soldBy`}>{t('products.soldBy')}</Label>
            <Select
              id={`${idPrefix}-soldBy`}
              value={form.soldBy}
              onChange={(v) => {
                const soldBy = v as ProductForm['soldBy']
                setForm({ ...form, soldBy, displayUnit: soldBy === 'piece' ? 'pcs' : 'kg' })
              }}
              options={[
                { value: 'weight', label: t('products.soldByOptions.weight') },
                { value: 'piece', label: t('products.soldByOptions.piece') },
              ]}
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-unit`}>{t('products.displayUnit')}</Label>
            <Select
              id={`${idPrefix}-unit`}
              value={form.displayUnit}
              disabled={form.soldBy === 'piece'}
              onChange={(v) => setForm({ ...form, displayUnit: v as ProductForm['displayUnit'] })}
              options={
                form.soldBy === 'piece'
                  ? [{ value: 'pcs', label: 'pcs' }]
                  : [
                      { value: 'kg', label: 'kg' },
                      { value: 'g', label: 'g' },
                    ]
              }
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-cost`}>{t('products.purchaseCost')}</Label>
            <Input
              id={`${idPrefix}-cost`}
              type="number"
              min="0"
              step="0.01"
              value={form.purchaseCost}
              onChange={(e) => setForm({ ...form, purchaseCost: e.target.value })}
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={`${idPrefix}-price`}>{t('products.sellingPrice')}</Label>
              <CurrencyToggle
                value={form.priceCurrency}
                onChange={(v) => setForm(retargetPriceCurrency(form, v, money))}
              />
            </div>
            <Input
              id={`${idPrefix}-price`}
              type="number"
              min="0"
              step={priceStep}
              value={form.sellingPrice}
              onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
              className="mt-1.5 font-mono"
            />
            <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
              {t('fx.priceIn')}: <Money usd={priceUsd} />
            </p>
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-min`}>
              {t('products.minStock')} ({form.displayUnit})
            </Label>
            <Input
              id={`${idPrefix}-min`}
              type="number"
              min="0"
              step="0.001"
              value={form.minStock}
              onChange={(e) => setForm({ ...form, minStock: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-cat`}>{t('products.category')}</Label>
            <Select
              id={`${idPrefix}-cat`}
              value={form.categoryId}
              onChange={(v) => setForm({ ...form, categoryId: v })}
              options={[
                { value: '', label: t('common.none') },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
        </>
      ) : null}
    </div>
  )
}

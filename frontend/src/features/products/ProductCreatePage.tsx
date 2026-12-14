import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { useMoneySettingsValue } from '@/hooks/use-fx-rates'
import { api } from '@/lib/api'
import type { Product, ProductCategory } from '@/types/products'
import { ProductFormFields } from './ProductFormFields'
import { emptyProductForm, productFormToBody, type ProductForm } from './product-form'

export function ProductCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const money = useMoneySettingsValue()
  const [form, setForm] = useState<ProductForm>(emptyProductForm)
  const [error, setError] = useState<string | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<ProductCategory[]>('/api/categories'),
  })

  const categories = useMemo(
    () => (categoriesQuery.data ?? []).filter((c) => c.isActive),
    [categoriesQuery.data],
  )

  const createMutation = useMutation({
    mutationFn: () =>
      api<Product>('/api/products', { method: 'POST', body: productFormToBody(form, money) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['products'] })
      navigate('/products')
    },
    onError: (err: Error) => setError(err.message),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    createMutation.mutate()
  }

  return (
    <div className="ui-scroll-page">
      <PageHeader title={t('products.createTitle')} subtitle={t('products.createSubtitle')} backTo="/products" />
      <form onSubmit={onSubmit} className="ui-card mt-4 max-w-3xl space-y-4 p-4 sm:p-5">
        <ProductFormFields form={form} setForm={setForm} idPrefix="new" categories={categories} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={createMutation.isPending}>
            {t('common.save')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/products')}>
            {t('common.cancel')}
          </Button>
          {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
        </div>
      </form>
    </div>
  )
}

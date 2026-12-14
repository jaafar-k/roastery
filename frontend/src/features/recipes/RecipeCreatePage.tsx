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

export function RecipeCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [productId, setProductId] = useState('')
  const [yieldQty, setYieldQty] = useState('1')
  const [ingredientId, setIngredientId] = useState('')
  const [ingredientQty, setIngredientQty] = useState('0.5')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const productsQuery = useQuery({
    queryKey: ['products-recipes'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200'),
  })

  const products = productsQuery.data?.items ?? []
  const finished = products.filter((p) => p.kind === 'finished' || p.kind === 'merchandise')
  const ingredients = products.filter((p) => p.kind === 'raw_material' || p.kind === 'finished')

  const createMutation = useMutation({
    mutationFn: () =>
      api('/api/recipes', {
        method: 'POST',
        body: {
          productId,
          name,
          yieldQuantityDisplay: Number(yieldQty),
          notes: notes || null,
          ingredients: [{ productId: ingredientId, quantityDisplay: Number(ingredientQty) }],
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
      navigate('/recipes')
    },
    onError: (err: Error) => setError(err.message),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    createMutation.mutate()
  }

  return (
    <div className="ui-scroll-page">
      <PageHeader title={t('recipes.createTitle')} subtitle={t('recipes.createSubtitle')} backTo="/recipes" />
      <form onSubmit={onSubmit} className="ui-card mt-4 max-w-2xl space-y-3 p-4 sm:p-5">
        <div>
          <Label htmlFor="rname">{t('common.name')}</Label>
          <Input id="rname" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="finished">{t('recipes.finishedProduct')}</Label>
          <Select
            id="finished"
            required
            value={productId}
            onChange={setProductId}
            options={[
              { value: '', label: t('common.select') },
              ...finished.map((p) => ({
                value: p.id,
                label: `${p.sku} — ${p.name}`,
              })),
            ]}
          />
        </div>
        <div>
          <Label htmlFor="yield">{t('recipes.yieldQty')}</Label>
          <Input id="yield" required value={yieldQty} onChange={(e) => setYieldQty(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ing">{t('recipes.ingredient')}</Label>
          <Select
            id="ing"
            required
            value={ingredientId}
            onChange={setIngredientId}
            options={[
              { value: '', label: t('common.select') },
              ...ingredients.map((p) => ({
                value: p.id,
                label: `${p.sku} — ${p.name}`,
              })),
            ]}
          />
        </div>
        <div>
          <Label htmlFor="iqty">{t('recipes.ingredientQty')}</Label>
          <Input id="iqty" required value={ingredientQty} onChange={(e) => setIngredientQty(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" disabled={createMutation.isPending}>
            {t('common.save')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/recipes')}>
            {t('common.cancel')}
          </Button>
          {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
        </div>
      </form>
    </div>
  )
}

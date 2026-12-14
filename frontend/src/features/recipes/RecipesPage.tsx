import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Factory } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataHeaderRow, DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader } from '@/components/ui/list-page-header'
import { Pagination } from '@/components/ui/pagination'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { SelectionToolbar } from '@/components/ui/selection-toolbar'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { useRowSelection } from '@/hooks/use-row-selection'
import { formatDateTime, normalizeLocale } from '@/i18n/locale'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'
import type { Product } from '@/types/products'

type RecipeIngredient = {
  productId: string
  productSku: string
  productName: string
  quantityDisplay: number
  displayUnit: string
}

type Recipe = {
  id: string
  name: string
  productId: string
  productName: string
  notes: string | null
  isActive: boolean
  currentVersion?: {
    versionNumber: number
    yieldQuantityDisplay: number
    displayUnit: string
    ingredients?: RecipeIngredient[]
  } | null
}

type Batch = {
  id: string
  productName: string
  outputQuantityDisplay: number
  totalIngredientCost: number
  unitCost: number
  producedAt: string
  recipeVersionNumber: number
}

export function RecipesPage() {
  const { t, i18n } = useTranslation()
  const locale = normalizeLocale(i18n.language)
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [productId, setProductId] = useState('')
  const [ingredientId, setIngredientId] = useState('')
  const [ingredientQty, setIngredientQty] = useState('0.5')
  const [yieldQty, setYieldQty] = useState('1')
  const [produceRecipeId, setProduceRecipeId] = useState('')
  const [outputQty, setOutputQty] = useState('10')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editYield, setEditYield] = useState('1')
  const [editIngredientId, setEditIngredientId] = useState('')
  const [editIngredientQty, setEditIngredientQty] = useState('0.5')
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'name' | 'product'>('name')
  const [dir, setDir] = useState<SortDir>('asc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()
  const batchPaging = usePagination()

  useResetPageOnChange(resetPage, [search])

  const recipesQuery = useQuery({
    queryKey: ['recipes', search, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
      if (search.trim()) params.set('q', search.trim())
      return api<PagedResult<Recipe>>(`/api/recipes?${params}`)
    },
  })
  const recipeOptionsQuery = useQuery({
    queryKey: ['recipes-options'],
    queryFn: () => api<PagedResult<Recipe>>('/api/recipes?pageSize=200'),
  })
  const batchesQuery = useQuery({
    queryKey: ['production-batches', batchPaging.page, batchPaging.pageSize],
    queryFn: () =>
      api<PagedResult<Batch>>(
        `/api/production/batches?page=${batchPaging.page}&pageSize=${batchPaging.pageSize}`,
      ),
  })
  const productsQuery = useQuery({
    queryKey: ['products-recipes'],
    queryFn: () => api<PagedResult<Product>>('/api/products?pageSize=200'),
  })
  const detailQuery = useQuery({
    queryKey: ['recipe', selectedId],
    queryFn: () => api<Recipe>(`/api/recipes/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const products = productsQuery.data?.items ?? []
  const finished = products.filter((p) => p.kind === 'finished' || p.kind === 'merchandise')
  const ingredients = products.filter((p) => p.kind === 'raw_material' || p.kind === 'finished')
  const recipeOptions = recipeOptionsQuery.data?.items ?? []
  const batches = batchesQuery.data?.items ?? []
  // Client-side sort applies to the current page only
  const recipeRows = useMemo(() => {
    const items = recipesQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessor = sort === 'product' ? (r: Recipe) => r.productName : (r: Recipe) => r.name
    return [...items].sort(
      (a, b) =>
        accessor(a).localeCompare(accessor(b), undefined, { numeric: true, sensitivity: 'base' }) * factor,
    )
  }, [recipesQuery.data?.items, sort, dir])
  const rowIds = useMemo(() => recipeRows.map((r) => r.id), [recipeRows])
  const selection = useRowSelection(rowIds)

  useEffect(() => {
    if (!detailQuery.data) return
    setEditName(detailQuery.data.name)
    setEditYield(String(detailQuery.data.currentVersion?.yieldQuantityDisplay ?? 1))
    const first = detailQuery.data.currentVersion?.ingredients?.[0]
    setEditIngredientId(first?.productId ?? '')
    setEditIngredientQty(String(first?.quantityDisplay ?? 0.5))
  }, [detailQuery.data])

  const quickCreateMutation = useMutation({
    mutationFn: () =>
      api('/api/recipes', {
        method: 'POST',
        body: {
          productId,
          name,
          yieldQuantityDisplay: Number(yieldQty),
          notes: null,
          ingredients: [{ productId: ingredientId, quantityDisplay: Number(ingredientQty) }],
        },
      }),
    onSuccess: async () => {
      setName('')
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api(`/api/recipes/${selectedId}`, {
        method: 'PUT',
        body: {
          name: editName,
          yieldQuantityDisplay: Number(editYield),
          notes: null,
          isActive: true,
          ingredients: [{ productId: editIngredientId, quantityDisplay: Number(editIngredientQty) }],
        },
      }),
    onSuccess: async () => {
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recipes'] }),
        queryClient.invalidateQueries({ queryKey: ['recipe', selectedId] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/recipes/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null)
      if (selectedId === deleteTarget?.id) setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ deactivated: number }>('/api/recipes/bulk-deactivate', {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async (_data, ids) => {
      setBulkDeleteOpen(false)
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
      selection.clear()
      await queryClient.invalidateQueries({ queryKey: ['recipes'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const produceMutation = useMutation({
    mutationFn: () =>
      api('/api/production/batches', {
        method: 'POST',
        body: {
          recipeId: produceRecipeId,
          outputQuantityDisplay: Number(outputQty),
          wasteQuantityDisplay: 0,
          idempotencyKey: crypto.randomUUID(),
        },
      }),
    onSuccess: async () => {
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['production-batches'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-levels'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  function onQuickCreate(e: FormEvent, close: () => void) {
    e.preventDefault()
    quickCreateMutation.mutate(undefined, { onSuccess: () => close() })
  }

  function onProduce(e: FormEvent, close: () => void) {
    e.preventDefault()
    produceMutation.mutate(undefined, { onSuccess: () => close() })
  }

  return (
    <div className="ui-scroll-page">
      <ListPageHeader
        title={t('nav.recipes')}
        subtitle={t('recipes.subtitle')}
        actions={
          <>
            <QuickAddPopover icon={Factory} label={t('recipes.produceBatch')}>
              {({ close }) => (
                <form onSubmit={(e) => onProduce(e, close)} className="space-y-3">
                  <div>
                    <Label htmlFor="precipe">{t('recipes.recipe')}</Label>
                    <Select
                      id="precipe"
                      required
                      value={produceRecipeId}
                      onChange={setProduceRecipeId}
                      options={[
                        { value: '', label: t('common.select') },
                        ...recipeOptions.map((r) => ({
                          value: r.id,
                          label: r.name,
                        })),
                      ]}
                    />
                  </div>
                  <div>
                    <Label htmlFor="out">{t('recipes.outputQty')}</Label>
                    <Input id="out" required value={outputQty} onChange={(e) => setOutputQty(e.target.value)} />
                  </div>
                  <Button type="submit" size="sm" disabled={produceMutation.isPending}>
                    {t('recipes.produce')}
                  </Button>
                </form>
              )}
            </QuickAddPopover>
            <QuickAddPopover fullFormTo="/recipes/new" fullFormLabel={t('recipes.newRecipe')}>
              {({ close }) => (
                <form onSubmit={(e) => onQuickCreate(e, close)} className="space-y-3">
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
                    <Input
                      id="iqty"
                      required
                      value={ingredientQty}
                      onChange={(e) => setIngredientQty(e.target.value)}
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
        sort={{
          value: sort,
          onChange: (v) => setSort(v as 'name' | 'product'),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'name', label: t('common.sortName') },
            { value: 'product', label: t('inventory.product') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: recipesQuery.data?.totalCount ?? 0,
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

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div>
        {recipeRows.length === 0 ? (
          <ListEmpty>{t('recipes.emptyRecipes')}</ListEmpty>
        ) : (
          <ListCardsMobile className="mt-0">
            {recipeRows.map((r) => (
              <ListCard
                key={r.id}
                selectable
                selected={selection.isSelected(r.id)}
                selectionActive={selection.selectedCount > 0}
                onSelectChange={() => selection.toggle(r.id)}
                onOpen={() => {
                  setError(null)
                  setSelectedId(r.id)
                }}
                onDelete={() => setDeleteTarget(r)}
                title={r.name}
                subtitle={r.productName}
                trailing={
                  r.currentVersion
                    ? `v${r.currentVersion.versionNumber}`
                    : '—'
                }
              >
                <ListCardMeta
                  label={t('recipes.version')}
                  value={
                    r.currentVersion
                      ? `${r.currentVersion.yieldQuantityDisplay} ${r.currentVersion.displayUnit}`
                      : '—'
                  }
                />
              </ListCard>
            ))}
          </ListCardsMobile>
        )}
        <ListTableDesktop className="mt-0">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
              <DataHeaderRow
                selectable
                allSelected={selection.allSelected}
                someSelected={selection.someSelected}
                onToggleAll={selection.toggleAll}
                showActions
              >
                <th className="px-3 font-medium">{t('recipes.recipe')}</th>
                <th className="px-3 font-medium">{t('inventory.product')}</th>
                <th className="px-3 font-medium">{t('recipes.version')}</th>
              </DataHeaderRow>
            </thead>
            <tbody>
              {recipeRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={5}>
                    {t('recipes.emptyRecipes')}
                  </td>
                </tr>
              ) : (
                recipeRows.map((r) => (
                  <DataRow
                    key={r.id}
                    selectable
                    selected={selection.isSelected(r.id)}
                    onSelectChange={() => selection.toggle(r.id)}
                    onOpen={() => {
                      setError(null)
                      setSelectedId(r.id)
                    }}
                    onDelete={() => setDeleteTarget(r)}
                  >
                    <td className="px-3 py-1.5">{r.name}</td>
                    <td className="px-3 py-1.5">{r.productName}</td>
                    <td className="px-3 py-1.5 font-mono text-xs">
                      v{r.currentVersion?.versionNumber ?? '—'} / {r.currentVersion?.yieldQuantityDisplay}
                      {r.currentVersion ? ` ${r.currentVersion.displayUnit}` : ''}
                    </td>
                  </DataRow>
                ))
              )}
            </tbody>
          </table>
        </ListTableDesktop>
        </div>

        <div>
        {batches.length === 0 ? (
          <ListEmpty>{t('recipes.emptyBatches')}</ListEmpty>
        ) : (
          <ListCardsMobile className="mt-0">
            {batches.map((b) => (
              <ListCard
                key={b.id}
                title={b.productName}
                subtitle={`${formatDateTime(b.producedAt, locale)} · v${b.recipeVersionNumber}`}
                trailing={b.outputQuantityDisplay}
              >
                <ListCardMeta label={t('recipes.qtyCost')} value={b.unitCost.toFixed(4)} />
                <ListCardMeta label={t('common.total')} value={b.totalIngredientCost.toFixed(2)} />
              </ListCard>
            ))}
          </ListCardsMobile>
        )}
        <ListTableDesktop className="mt-0">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
              <tr>
                <th className="px-3 font-medium">{t('recipes.produced')}</th>
                <th className="px-3 font-medium">{t('inventory.product')}</th>
                <th className="px-3 font-medium">{t('recipes.qtyCost')}</th>
              </tr>
            </thead>
            <tbody>
              {batches.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={3}>
                    {t('recipes.emptyBatches')}
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="border-b border-[var(--color-line)] last:border-0">
                    <td className="px-3 py-1.5 font-mono text-xs">{formatDateTime(b.producedAt, locale)}</td>
                    <td className="px-3 py-1.5">
                      {b.productName} (v{b.recipeVersionNumber})
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs">
                      {b.outputQuantityDisplay} @ {b.unitCost.toFixed(4)} ({t('common.total')}{' '}
                      {b.totalIngredientCost.toFixed(2)})
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ListTableDesktop>
        <Pagination
          className="mt-2"
          page={batchPaging.page}
          pageSize={batchPaging.pageSize}
          totalCount={batchesQuery.data?.totalCount ?? 0}
          onPageChange={batchPaging.setPage}
          onPageSizeChange={batchPaging.setPageSize}
        />
        </div>
      </div>

      <Drawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.name ?? t('common.details')}
        onClose={() => setSelectedId(null)}
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" form="recipe-edit-form" disabled={updateMutation.isPending}>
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
          <form
            id="recipe-edit-form"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              updateMutation.mutate()
            }}
          >
            <p className="text-sm text-[var(--color-ink-muted)]">{detailQuery.data?.productName}</p>
            <div>
              <Label htmlFor="edit-rname">{t('common.name')}</Label>
              <Input id="edit-rname" required value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-yield">{t('recipes.yieldQty')}</Label>
              <Input id="edit-yield" required value={editYield} onChange={(e) => setEditYield(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="edit-ing">{t('recipes.ingredient')}</Label>
              <Select
                id="edit-ing"
                required
                value={editIngredientId}
                onChange={setEditIngredientId}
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
              <Label htmlFor="edit-iqty">{t('recipes.ingredientQty')}</Label>
              <Input
                id="edit-iqty"
                required
                value={editIngredientQty}
                onChange={(e) => setEditIngredientQty(e.target.value)}
              />
            </div>
            {detailQuery.data?.currentVersion ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                {t('recipes.version')} v{detailQuery.data.currentVersion.versionNumber}
              </p>
            ) : null}
          </form>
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

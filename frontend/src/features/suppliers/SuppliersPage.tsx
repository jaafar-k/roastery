import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataHeaderRow, DataRow } from '@/components/ui/data-row'
import { Drawer } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ListCard,
  ListCardMeta,
  ListCardsMobile,
  ListEmpty,
  ListTableDesktop,
} from '@/components/ui/list-card'
import { ListPageHeader } from '@/components/ui/list-page-header'
import { QuickAddPopover } from '@/components/ui/quick-add-popover'
import { SelectionToolbar } from '@/components/ui/selection-toolbar'
import type { SortDir } from '@/hooks/use-list-controls'
import { usePagination, useResetPageOnChange } from '@/hooks/use-pagination'
import { useRowSelection } from '@/hooks/use-row-selection'
import { api } from '@/lib/api'
import type { PagedResult } from '@/types/paging'

type Supplier = {
  id: string
  name: string
  contactName: string | null
  phone: string | null
  email: string | null
  notes: string | null
  balance: number
  isActive: boolean
}

export function SuppliersPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [quickName, setQuickName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editContact, setEditContact] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'name' | 'balance'>('name')
  const [dir, setDir] = useState<SortDir>('asc')
  const { page, setPage, pageSize, setPageSize, resetPage } = usePagination()

  useResetPageOnChange(resetPage, [search])

  const listQuery = useQuery({
    queryKey: ['suppliers', search, page, pageSize],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        activeOnly: 'true',
      })
      if (search.trim()) params.set('q', search.trim())
      return api<PagedResult<Supplier>>(`/api/suppliers?${params}`)
    },
  })

  const detailQuery = useQuery({
    queryKey: ['supplier', selectedId],
    queryFn: () => api<Supplier>(`/api/suppliers/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  useEffect(() => {
    if (!detailQuery.data) return
    setEditName(detailQuery.data.name)
    setEditContact(detailQuery.data.contactName ?? '')
    setEditPhone(detailQuery.data.phone ?? '')
    setEditEmail(detailQuery.data.email ?? '')
    setEditNotes(detailQuery.data.notes ?? '')
  }, [detailQuery.data])

  // Client-side sort applies to the current page only
  const rows = useMemo(() => {
    const items = listQuery.data?.items ?? []
    const factor = dir === 'asc' ? 1 : -1
    const accessor = sort === 'balance' ? (s: Supplier) => s.balance : (s: Supplier) => s.name
    return [...items].sort((a, b) => {
      const av = accessor(a)
      const bv = accessor(b)
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * factor
    })
  }, [listQuery.data?.items, sort, dir])
  const rowIds = useMemo(() => rows.map((s) => s.id), [rows])
  const selection = useRowSelection(rowIds)

  const quickCreateMutation = useMutation({
    mutationFn: () =>
      api<Supplier>('/api/suppliers', {
        method: 'POST',
        body: { name: quickName, phone: null, contactName: null, email: null, notes: null },
      }),
    onSuccess: async () => {
      setQuickName('')
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: () =>
      api(`/api/suppliers/${selectedId}`, {
        method: 'PUT',
        body: {
          name: editName,
          contactName: editContact || null,
          phone: editPhone || null,
          email: editEmail || null,
          notes: editNotes || null,
          isActive: true,
        },
      }),
    onSuccess: async () => {
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
        queryClient.invalidateQueries({ queryKey: ['supplier', selectedId] }),
      ])
    },
    onError: (err: Error) => setError(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/suppliers/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null)
      if (selectedId === deleteTarget?.id) setSelectedId(null)
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) =>
      api<{ deactivated: number }>('/api/suppliers/bulk-deactivate', {
        method: 'POST',
        body: { ids },
      }),
    onSuccess: async (_data, ids) => {
      setBulkDeleteOpen(false)
      if (selectedId && ids.includes(selectedId)) setSelectedId(null)
      selection.clear()
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  function onQuickCreate(e: FormEvent, close: () => void) {
    e.preventDefault()
    quickCreateMutation.mutate(undefined, { onSuccess: () => close() })
  }

  return (
    <div className="ui-list-page">
      <ListPageHeader
        title={t('nav.suppliers')}
        subtitle={t('suppliers.subtitle')}
        actions={
          <QuickAddPopover fullFormTo="/suppliers/new" fullFormLabel={t('suppliers.createTitle')}>
            {({ close }) => (
              <form onSubmit={(e) => onQuickCreate(e, close)} className="space-y-3">
                <div>
                  <Label htmlFor="qname">{t('common.name')}</Label>
                  <Input
                    id="qname"
                    required
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    autoFocus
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
        }
        search={{ value: search, onChange: setSearch }}
        sort={{
          value: sort,
          onChange: (v) => setSort(v as 'name' | 'balance'),
          dir,
          onToggleDir: () => setDir((d) => (d === 'asc' ? 'desc' : 'asc')),
          options: [
            { value: 'name', label: t('common.sortName') },
            { value: 'balance', label: t('common.sortBalance') },
          ],
        }}
        pagination={{
          page,
          pageSize,
          totalCount: listQuery.data?.totalCount ?? 0,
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

      {rows.length === 0 ? (
        <ListEmpty>{t('suppliers.empty')}</ListEmpty>
      ) : (
        <ListCardsMobile>
          {rows.map((s) => (
            <ListCard
              key={s.id}
              selectable
              selected={selection.isSelected(s.id)}
              selectionActive={selection.selectedCount > 0}
              onSelectChange={() => selection.toggle(s.id)}
              onOpen={() => {
                setError(null)
                setSelectedId(s.id)
              }}
              onDelete={() => setDeleteTarget(s)}
              title={s.name}
              subtitle={s.phone ?? s.contactName ?? '—'}
              trailing={s.balance.toFixed(2)}
            >
              {s.email ? <ListCardMeta label={t('common.email')} value={s.email} /> : null}
            </ListCard>
          ))}
        </ListCardsMobile>
      )}

      <ListTableDesktop>
        <table className="w-full text-start text-sm">
          <thead className="border-b border-[var(--color-line)] bg-[var(--color-secondary)]/55 text-[var(--color-ink-muted)]">
            <DataHeaderRow
              selectable
              allSelected={selection.allSelected}
              someSelected={selection.someSelected}
              onToggleAll={selection.toggleAll}
              showActions
            >
              <th className="px-3 font-medium">{t('common.name')}</th>
              <th className="px-3 font-medium">{t('common.phone')}</th>
              <th className="px-3 font-medium">{t('common.balance')}</th>
            </DataHeaderRow>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[var(--color-ink-muted)]" colSpan={5}>
                  {t('suppliers.empty')}
                </td>
              </tr>
            ) : (
              rows.map((s) => (
                <DataRow
                  key={s.id}
                  selectable
                  selected={selection.isSelected(s.id)}
                  onSelectChange={() => selection.toggle(s.id)}
                  onOpen={() => {
                    setError(null)
                    setSelectedId(s.id)
                  }}
                  onDelete={() => setDeleteTarget(s)}
                >
                  <td className="px-3 py-1.5">{s.name}</td>
                  <td className="px-3 py-1.5 text-[var(--color-ink-muted)]">{s.phone ?? '—'}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{s.balance.toFixed(2)}</td>
                </DataRow>
              ))
            )}
          </tbody>
        </table>
      </ListTableDesktop>

      <Drawer
        open={Boolean(selectedId)}
        title={detailQuery.data?.name ?? t('common.details')}
        onClose={() => setSelectedId(null)}
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" form="supplier-edit-form" disabled={updateMutation.isPending}>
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
            id="supplier-edit-form"
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              updateMutation.mutate()
            }}
          >
            <div>
              <Label htmlFor="s-name">{t('common.name')}</Label>
              <Input id="s-name" required value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="s-contact">{t('suppliers.contact')}</Label>
              <Input id="s-contact" value={editContact} onChange={(e) => setEditContact(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="s-phone">{t('common.phone')}</Label>
              <Input id="s-phone" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="s-email">{t('common.email')}</Label>
              <Input id="s-email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="s-notes">{t('common.notes')}</Label>
              <Input id="s-notes" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </div>
            {detailQuery.data ? (
              <p className="text-xs text-[var(--color-ink-muted)]">
                {t('common.balance')}: {detailQuery.data.balance.toFixed(2)}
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

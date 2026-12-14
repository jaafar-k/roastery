import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'

export function SupplierCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [contactName, setContactName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: () =>
      api('/api/suppliers', {
        method: 'POST',
        body: {
          name,
          contactName: contactName || null,
          phone: phone || null,
          email: email || null,
          notes: notes || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      navigate('/suppliers')
    },
    onError: (err: Error) => setError(err.message),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    createMutation.mutate()
  }

  return (
    <div className="ui-scroll-page">
      <PageHeader title={t('suppliers.createTitle')} subtitle={t('suppliers.createSubtitle')} backTo="/suppliers" />
      <form onSubmit={onSubmit} className="ui-card mt-4 max-w-xl space-y-3 p-4 sm:p-5">
        <div>
          <Label htmlFor="name">{t('common.name')}</Label>
          <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="contact">{t('suppliers.contact')}</Label>
          <Input id="contact" value={contactName} onChange={(e) => setContactName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="phone">{t('common.phone')}</Label>
          <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="email">{t('common.email')}</Label>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="notes">{t('common.notes')}</Label>
          <Input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" disabled={createMutation.isPending}>
            {t('common.save')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => navigate('/suppliers')}>
            {t('common.cancel')}
          </Button>
          {error ? <span className="text-sm text-[var(--color-danger)]">{error}</span> : null}
        </div>
      </form>
    </div>
  )
}

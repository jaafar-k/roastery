import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { PaymentStatus } from '@/types/sales'

const styles: Record<PaymentStatus, string> = {
  paid: 'bg-[var(--color-secondary)]/60 text-[var(--color-ink-muted)]',
  partial: 'bg-[var(--color-warning)]/15 text-[var(--color-warning)]',
  unpaid: 'bg-[var(--color-danger)]/12 text-[var(--color-danger)]',
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[0.7rem] font-medium',
        styles[status] ?? styles.paid,
      )}
    >
      {t(`sales.status.${status}`)}
    </span>
  )
}

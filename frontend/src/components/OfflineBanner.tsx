import { useTranslation } from 'react-i18next'
import { useOfflineStatus } from '@/hooks/use-offline-status'
import { syncOfflineQueue } from '@/lib/offline-sync'
import { cn } from '@/lib/utils'

export function OfflineBanner() {
  const { t } = useTranslation()
  const { online, pending } = useOfflineStatus()

  if (online && pending === 0) return null

  return (
    <div
      role="status"
      className={cn(
        'shrink-0 border-b px-3 py-1.5 text-center text-xs font-medium',
        online
          ? 'border-[var(--color-accent)]/25 bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
          : 'border-[var(--color-danger)]/25 bg-[var(--color-danger)]/10 text-[var(--color-danger)]',
      )}
    >
      {!online ? (
        <span>
          {t('offline.banner')}
          {pending > 0 ? ` · ${t('offline.pending', { count: pending })}` : ''}
        </span>
      ) : (
        <button
          type="button"
          className="underline-offset-2 hover:underline"
          onClick={() => void syncOfflineQueue()}
        >
          {t('offline.pendingSync', { count: pending })}
        </button>
      )}
    </div>
  )
}

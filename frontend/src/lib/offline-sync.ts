import { api } from '@/lib/api'
import { flushOfflineQueue, type QueuedMutation } from '@/lib/offline-queue'

async function sendQueued(item: QueuedMutation) {
  await api(item.path, {
    method: item.method,
    body: item.body,
    skipOfflineQueue: true,
  })
}

/** Drain the offline mutation queue; returns how many synced. */
export async function syncOfflineQueue() {
  return flushOfflineQueue(sendQueued)
}

let started = false

/** Wire online/visibility listeners once (call from app root). */
export function startOfflineSync(onFlushed?: (flushed: number) => void) {
  if (started || typeof window === 'undefined') return
  started = true

  const run = () => {
    void syncOfflineQueue().then(({ flushed }) => {
      if (flushed > 0) onFlushed?.(flushed)
    })
  }

  window.addEventListener('online', run)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) run()
  })
  // Initial attempt in case we queued while the tab was backgrounded.
  if (navigator.onLine) run()
}

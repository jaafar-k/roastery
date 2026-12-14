import { useEffect, useState } from 'react'
import { queuedMutationCount, subscribeOfflineQueue } from '@/lib/offline-queue'

export function useOfflineStatus() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [pending, setPending] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function refresh() {
      setOnline(navigator.onLine)
      try {
        const count = await queuedMutationCount()
        if (!cancelled) setPending(count)
      } catch {
        if (!cancelled) setPending(0)
      }
    }

    void refresh()
    return subscribeOfflineQueue(() => {
      void refresh()
    })
  }, [])

  return { online, pending }
}

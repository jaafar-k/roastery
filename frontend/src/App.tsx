import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { AppRouter } from '@/app/router'
import { AuthProvider } from '@/hooks/use-auth'
import { ThemeProvider } from '@/hooks/use-theme'
import { invalidateTill } from '@/features/money/TillPanel'
import { startOfflineSync } from '@/lib/offline-sync'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function OfflineSyncBootstrap() {
  useEffect(() => {
    startOfflineSync((flushed) => {
      if (flushed <= 0) return
      void queryClient.invalidateQueries({ queryKey: ['pos-products'] })
      invalidateTill(queryClient)
    })
  }, [])
  return null
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <OfflineSyncBootstrap />
          <AppRouter />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

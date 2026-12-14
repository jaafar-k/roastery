import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  applyDocumentTheme,
  cycleTheme,
  normalizeTheme,
  persistTheme,
  readStoredTheme,
  resolveTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '@/theme/theme'

type ThemeContextValue = {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (next: ThemePreference) => void
  cycle: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => readStoredTheme() ?? 'system',
  )
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(readStoredTheme() ?? 'system'))

  const setPreference = useCallback((next: ThemePreference) => {
    const normalized = normalizeTheme(next)
    persistTheme(normalized)
    applyDocumentTheme(normalized)
    setPreferenceState(normalized)
    setResolved(resolveTheme(normalized))
  }, [])

  const cycle = useCallback(() => {
    setPreference(cycleTheme(preference))
  }, [preference, setPreference])

  useEffect(() => {
    applyDocumentTheme(preference)
    setResolved(resolveTheme(preference))
  }, [preference])

  useEffect(() => {
    if (preference !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function onChange() {
      applyDocumentTheme('system')
      setResolved(resolveTheme('system'))
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [preference])

  const value = useMemo(
    () => ({ preference, resolved, setPreference, cycle }),
    [preference, resolved, setPreference, cycle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}

import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { OfflineBanner } from '@/components/OfflineBanner'
import { useMediaQuery } from '@/hooks/use-media-query'
import { AppSidebar } from './AppSidebar'
import { MobileBottomNav } from './MobileBottomNav'
import { pageTitleKey } from './nav-config'

export function AppShell() {
  const { t } = useTranslation()
  const location = useLocation()
  const isPos = location.pathname === '/pos'
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [menuOpen, setMenuOpen] = useState(false)
  const pageTitle = t(pageTitleKey(location.pathname))

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (isDesktop) setMenuOpen(false)
  }, [isDesktop])

  useEffect(() => {
    document.documentElement.classList.add('app-shell-lock')
    return () => document.documentElement.classList.remove('app-shell-lock')
  }, [])

  useEffect(() => {
    document.body.classList.toggle('overflow-hidden', menuOpen && !isDesktop)
    return () => document.body.classList.remove('overflow-hidden')
  }, [menuOpen, isDesktop])

  const drawerOpen = isDesktop || menuOpen

  return (
    <div className="flex h-dvh max-h-dvh overflow-hidden bg-[var(--color-canvas)]">
      <button
        type="button"
        tabIndex={menuOpen ? 0 : -1}
        aria-hidden={!menuOpen}
        aria-label={t('common.closeMenu')}
        className={`ui-nav-scrim fixed inset-0 z-30 bg-[rgb(42_26_20_/55%)] md:hidden ${
          menuOpen ? 'ui-nav-open' : ''
        }`}
        onClick={() => setMenuOpen(false)}
      />

      <AppSidebar
        mobileOpen={drawerOpen}
        onClose={() => setMenuOpen(false)}
        onNavigate={() => setMenuOpen(false)}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <OfflineBanner />
        <header className="z-20 flex shrink-0 items-center gap-2 border-b border-[var(--color-line)] bg-[var(--color-surface)]/92 px-3 py-2.5 backdrop-blur-md md:hidden safe-top">
          <div className="flex min-w-0 items-center gap-1.5">
            <img
              src="/icon.svg"
              alt=""
              width={22}
              height={22}
              className="size-[1.35rem] shrink-0 rounded-[0.35rem]"
              aria-hidden
            />
            <span className="shrink-0 text-sm text-[var(--color-ink-muted)]">{t('appName')}</span>
            <ChevronRight className="size-3.5 shrink-0 text-[var(--color-ink-muted)] rtl:rotate-180" aria-hidden />
            <span className="truncate text-[0.95rem] font-semibold tracking-tight text-[var(--color-ink)]">
              {pageTitle}
            </span>
          </div>
        </header>

        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div
            className={
              isPos
                ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden pb-[4.75rem] md:pb-0'
                : 'mx-auto flex w-full max-w-7xl min-h-0 flex-1 flex-col overflow-hidden px-3 pt-3 pb-[4.75rem] sm:px-5 sm:pt-4 md:pb-2'
            }
          >
            <Outlet />
          </div>
        </main>
      </div>

      <MobileBottomNav
        menuOpen={menuOpen}
        onOpenMenu={() => setMenuOpen((open) => !open)}
      />
    </div>
  )
}

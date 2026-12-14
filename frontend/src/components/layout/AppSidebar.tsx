import { LogOut, X } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { ThemeSwitcher } from '@/components/ThemeSwitcher'
import { useAuth } from '@/hooks/use-auth'
import { cn } from '@/lib/utils'
import { NAV_ITEMS } from './nav-config'

type Props = {
  mobileOpen?: boolean
  onNavigate?: () => void
  onClose?: () => void
}

export function AppSidebar({ mobileOpen = false, onNavigate, onClose }: Props) {
  const { t } = useTranslation()
  const location = useLocation()
  const { hasPermission, user, logout } = useAuth()
  const displayName = user?.displayName?.trim() || user?.username || ''
  const truncatedName =
    displayName.length > 13 ? `${displayName.slice(0, 13)}…` : displayName
  const initial = (displayName[0] ?? '?').toUpperCase()

  const profileCard = (
    <div className="m-2.5 flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] bg-white/5 px-1.5 py-1">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div
          className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--color-sidebar-active)] text-xs font-semibold text-[#fffaf4]"
          aria-hidden
        >
          {initial}
        </div>
        <span
          className="min-w-0 truncate text-xs font-medium text-[#fffaf4]"
          title={[displayName, user?.roleName].filter(Boolean).join(' · ')}
        >
          {truncatedName}
        </span>
      </div>
      <div className="flex shrink-0 items-center">
        <ThemeSwitcher iconOnly tone="dark" />
        <LanguageSwitcher iconOnly tone="dark" />
        <button
          type="button"
          onClick={() => void logout()}
          className="inline-grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-[#fffaf4]"
          aria-label={t('auth.logout')}
          title={t('auth.logout')}
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  )

  return (
    <aside
      id="app-sidebar"
      aria-hidden={!mobileOpen}
      inert={!mobileOpen ? true : undefined}
      className={cn(
        'ui-nav-drawer flex shrink-0 flex-col overflow-hidden bg-[var(--color-sidebar)] text-[#fffaf4]',
        // Desktop rail
        'md:relative md:inset-auto md:h-dvh md:max-h-dvh md:w-[min(18rem,88vw)] md:pointer-events-auto',
        // Mobile: full-page menu (bottom bar sits above via z-index)
        'fixed inset-0 z-40 max-md:h-dvh max-md:w-full',
        mobileOpen ? 'ui-nav-open max-md:pointer-events-auto' : 'max-md:pointer-events-none',
      )}
    >
      <div className="order-1 flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-3 md:px-5 md:py-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src="/icon.svg"
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-[var(--radius-md)]"
            aria-hidden
          />
          <div className="min-w-0">
            <div className="truncate text-[1.05rem] font-semibold tracking-tight">{t('appName')}</div>
            <div className="truncate text-[0.7rem] text-[var(--color-sidebar-muted)]">{t('appTagline')}</div>
          </div>
        </div>
        <button
          type="button"
          className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--color-sidebar-muted)] hover:bg-white/10 hover:text-[#fffaf4] md:hidden"
          onClick={onClose}
          aria-label={t('common.closeMenu')}
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Mobile: profile under header; desktop: footer */}
      <div className="order-2 shrink-0 md:order-3">{profileCard}</div>

      <nav className="order-3 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2.5 py-2.5 pb-[5.25rem] [scrollbar-gutter:auto] md:order-2 md:pb-2.5">
        {NAV_ITEMS.filter((item) => hasPermission(item.permission)).map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/' || item.to === '/inventory'}
              onClick={onNavigate}
              className={({ isActive }) => {
                const active =
                  item.to === '/inventory'
                    ? isActive || location.pathname.startsWith('/inventory/adjust')
                    : isActive
                return cn(
                  'flex min-h-10 items-center gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-sm text-[var(--color-sidebar-muted)] transition-colors hover:bg-[var(--color-sidebar-hover)] hover:text-[#fffaf4]',
                  active &&
                    'bg-[var(--color-sidebar-active)] font-medium text-[#fffaf4] shadow-[inset_0_1px_0_rgb(255_255_255_/_8%)]',
                )
              }}
            >
              <Icon className="size-4 shrink-0 opacity-90" />
              <span className="truncate">{t(item.labelKey)}</span>
            </NavLink>
          )
        })}
      </nav>
    </aside>
  )
}

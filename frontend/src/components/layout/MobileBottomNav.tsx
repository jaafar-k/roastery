import { Menu } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/use-auth'
import { cn } from '@/lib/utils'
import { MOBILE_TAB_PATHS, NAV_ITEMS } from './nav-config'

type Props = {
  menuOpen: boolean
  onOpenMenu: () => void
}

/** Floating 5-tab bar for phones: Dashboard · POS · Sales · Products · Menu. Stays above the full-page menu. */
export function MobileBottomNav({ menuOpen, onOpenMenu }: Props) {
  const { t } = useTranslation()
  const { hasPermission } = useAuth()
  const tabs = NAV_ITEMS.filter(
    (item) =>
      (MOBILE_TAB_PATHS as readonly string[]).includes(item.to) && hasPermission(item.permission),
  )

  return (
    <>
      {!menuOpen ? <div className="ui-mobile-nav-fade md:hidden" aria-hidden /> : null}
      <nav className="ui-mobile-nav md:hidden" aria-label={t('common.openMenu')}>
        {tabs.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn('ui-mobile-nav-item', isActive && 'ui-mobile-nav-item-active')
              }
            >
              <Icon className="size-[1.15rem]" aria-hidden />
              <span>{t(item.labelKey)}</span>
            </NavLink>
          )
        })}
        <button
          type="button"
          className={cn('ui-mobile-nav-item', menuOpen && 'ui-mobile-nav-item-active')}
          aria-expanded={menuOpen}
          aria-controls="app-sidebar"
          aria-label={t('common.openMenu')}
          onClick={onOpenMenu}
        >
          <Menu className="size-[1.15rem]" aria-hidden />
          <span>{t('common.menu')}</span>
        </button>
      </nav>
    </>
  )
}

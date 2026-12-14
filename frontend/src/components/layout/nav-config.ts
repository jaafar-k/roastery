import {
  ArrowLeftRight,
  Boxes,
  Coffee,
  FileBarChart2,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Trash2,
  Truck,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = {
  to: string
  labelKey: string
  icon: LucideIcon
  permission: string
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/pos', labelKey: 'nav.pos', icon: ShoppingCart, permission: 'pos.use' },
  { to: '/money', labelKey: 'nav.money', icon: Wallet, permission: 'reports.view' },
  { to: '/sales', labelKey: 'nav.sales', icon: Receipt, permission: 'sales.view' },
  { to: '/inventory', labelKey: 'nav.inventory', icon: Warehouse, permission: 'inventory.manage' },
  {
    to: '/inventory/movements',
    labelKey: 'nav.stockMovements',
    icon: ArrowLeftRight,
    permission: 'inventory.manage',
  },
  { to: '/purchases', labelKey: 'nav.purchases', icon: Boxes, permission: 'purchases.manage' },
  { to: '/products', labelKey: 'nav.products', icon: Package, permission: 'products.manage' },
  { to: '/recipes', labelKey: 'nav.recipes', icon: Coffee, permission: 'recipes.manage' },
  { to: '/customers', labelKey: 'nav.customers', icon: Users, permission: 'customers.manage' },
  { to: '/suppliers', labelKey: 'nav.suppliers', icon: Truck, permission: 'suppliers.manage' },
  { to: '/reports', labelKey: 'nav.reports', icon: FileBarChart2, permission: 'reports.view' },
  { to: '/recycle-bin', labelKey: 'nav.recycleBin', icon: Trash2, permission: 'recycle.manage' },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings, permission: 'settings.manage' },
] as const

/** Primary tabs shown in the floating mobile bottom bar. */
export const MOBILE_TAB_PATHS = ['/', '/pos', '/sales', '/products'] as const

/** Resolve i18n nav label key from the current pathname (longest path wins). */
export function pageTitleKey(pathname: string): string {
  if (pathname === '/') return 'nav.dashboard'
  let best: (typeof NAV_ITEMS)[number] | undefined
  for (const item of NAV_ITEMS) {
    if (item.to === '/') continue
    if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
      if (!best || item.to.length > best.to.length) best = item
    }
  }
  return best?.labelKey ?? 'nav.dashboard'
}

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { LoginPage } from '@/features/auth/LoginPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { CustomerCreatePage } from '@/features/customers/CustomerCreatePage'
import { CustomersPage } from '@/features/customers/CustomersPage'
import { InventoryAdjustPage } from '@/features/inventory/InventoryAdjustPage'
import { InventoryPage } from '@/features/inventory/InventoryPage'
import { StockMovementsPage } from '@/features/inventory/StockMovementsPage'
import { PosPage } from '@/features/pos/PosPage'
import { ProductCreatePage } from '@/features/products/ProductCreatePage'
import { ProductsPage } from '@/features/products/ProductsPage'
import { PurchaseCreatePage } from '@/features/purchases/PurchaseCreatePage'
import { PurchasesPage } from '@/features/purchases/PurchasesPage'
import { RecipeCreatePage } from '@/features/recipes/RecipeCreatePage'
import { RecipesPage } from '@/features/recipes/RecipesPage'
import { MoneyPage } from '@/features/money/MoneyPage'
import { RecycleBinPage } from '@/features/recycle-bin/RecycleBinPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { SalesPage } from '@/features/sales/SalesPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { SupplierCreatePage } from '@/features/suppliers/SupplierCreatePage'
import { SuppliersPage } from '@/features/suppliers/SuppliersPage'
import { ProtectedRoute } from './ProtectedRoute'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="pos" element={<PosPage />} />
            <Route path="sales" element={<SalesPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="products/new" element={<ProductCreatePage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="inventory/movements" element={<StockMovementsPage />} />
            <Route path="inventory/adjust" element={<InventoryAdjustPage />} />
            <Route path="purchases" element={<PurchasesPage />} />
            <Route path="purchases/new" element={<PurchaseCreatePage />} />
            <Route path="recipes" element={<RecipesPage />} />
            <Route path="recipes/new" element={<RecipeCreatePage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="customers/new" element={<CustomerCreatePage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="suppliers/new" element={<SupplierCreatePage />} />
            <Route path="recycle-bin" element={<RecycleBinPage />} />
            <Route path="money" element={<MoneyPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

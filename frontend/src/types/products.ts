export type ProductCategory = {
  id: string
  name: string
  sortOrder: number
  isActive: boolean
}

export type Product = {
  id: string
  sku: string
  barcode: string | null
  name: string
  description: string | null
  categoryId: string | null
  categoryName: string | null
  kind: 'raw_material' | 'finished' | 'merchandise'
  soldBy: 'weight' | 'piece'
  purchaseCost: number
  sellingPrice: number
  minStock: number
  displayUnit: 'g' | 'kg' | 'pcs'
  imagePath: string | null
  isActive: boolean
  quantityOnHand: number
  weightedAvgCost: number
  quantityOnHandDisplay: number
  minStockDisplay: number
}

export type { PagedResult } from './paging'

export type InventoryLevel = {
  productId: string
  sku: string
  name: string
  kind: string
  soldBy: string
  displayUnit: string
  quantityOnHand: number
  quantityOnHandDisplay: number
  weightedAvgCost: number
  minStock: number
  minStockDisplay: number
  inventoryValue: number
  isLowStock: boolean
}

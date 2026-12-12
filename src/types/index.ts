export type Role = 'admin' | 'operator_us' | 'operator_mx'

export interface UserProfile {
  active: boolean
  role: Role
  warehouses: string[]
  canViewCosts: boolean
}

export interface Warehouse {
  name: string
  active: boolean
}

export interface Product {
  id: string
  sku: string
  barcode?: string
  name: string
  description?: string
  brand?: string
  category?: string
  subcategory?: string
  variant?: string
  unit: string
  supplierId?: string
  purchaseCost: number
  purchaseCurrency: 'USD' | 'MXN'
  salePriceMXN: number
  salePriceUSD?: number
  stockMinimum: Record<string, number>
  lotControlled: boolean
  expiryControlled: boolean
  active: boolean
  photoUrl?: string
  createdAt?: unknown
  updatedAt?: unknown
}

export interface InventoryBalance {
  id: string
  productId: string
  warehouseId: string
  available: number
  reserved: number
  transit: number
  averageCostMXN: number
  averageCostUSD: number
  averageCostMXNCents?: number
  averageCostUSDCents?: number
  updatedAt?: unknown
}

export interface StockMovement {
  id: string
  warehouseId: string
  productId: string
  type: 'ENTRY' | 'EXIT'
  reason: string
  quantity: number
  unitCost: number
  currency: 'USD' | 'MXN'
  exchangeRate?: number
  reference?: string
  observation?: string
  userId: string
  userEmail?: string
  createdAt?: unknown
}

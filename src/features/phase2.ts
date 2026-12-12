export interface ProductFormValues {
  sku: string
  barcode: string
  name: string
  description: string
  brand: string
  category: string
  subcategory: string
  variant: string
  unit: string
  purchaseCostCents: number
  purchaseCurrency: 'USD' | 'MXN'
  salePriceMXNCents: number
  salePriceUSDCents: number
  stockMinimum: Record<string, number>
  lotControlled: boolean
  expiryControlled: boolean
  active: boolean
}

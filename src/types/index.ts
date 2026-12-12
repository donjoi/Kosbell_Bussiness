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

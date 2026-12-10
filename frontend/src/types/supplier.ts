import type { PaginationQuery } from './api'

/** backend: modules/suppliers/entities/supplier.entity.ts */
export interface Supplier {
  id: string
  name: string
  contactName: string | null
  phone: string | null
  telegram: string | null
  email: string | null
  address: string | null
  note: string | null
  isActive: boolean
  createdAt: string
}

export type SupplierQuery = PaginationQuery

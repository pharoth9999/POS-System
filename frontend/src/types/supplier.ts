import type { PaginationQuery } from './api'

/** backend: modules/suppliers/entities/supplier.entity.ts. Only a code and a name. */
export interface Supplier {
  id: string
  /** Typed by the admin, e.g. "ABV". Unique, ignoring case. */
  code: string
  /** Unique, ignoring case. */
  name: string
  isActive: boolean
  createdAt: string
}

/** backend: common/dto/catalog-query.dto.ts. `search` matches code or name. */
export interface SupplierQuery extends PaginationQuery {
  isActive?: boolean
}

/** backend: modules/suppliers/dto/create-supplier.dto.ts */
export interface CreateSupplierRequest {
  code: string
  name: string
}

/** backend: modules/suppliers/dto/update-supplier.dto.ts. `isActive: false` deactivates (never deleted). */
export interface UpdateSupplierRequest {
  code?: string
  name?: string
  isActive?: boolean
}

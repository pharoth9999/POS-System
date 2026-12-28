import type { PaginationQuery } from './api'

/** backend: modules/suppliers/entities/supplier.entity.ts. Only a code and a name. Deleted only while no purchase names it. */
export interface Supplier {
  id: string
  /** Typed by the admin, e.g. "ABV". Unique, ignoring case. */
  code: string
  /** Unique, ignoring case. */
  name: string
  isActive: boolean
  createdAt: string
}

/** backend: modules/suppliers/dto/supplier-list-item.dto.ts. A row of GET /suppliers. */
export interface SupplierListItem extends Supplier {
  /** Purchases that name this supplier. Delete is only allowed at 0. */
  purchaseCount: number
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

/** backend: modules/suppliers/dto/update-supplier.dto.ts. `isActive: false` deactivates. */
export interface UpdateSupplierRequest {
  code?: string
  name?: string
  isActive?: boolean
}

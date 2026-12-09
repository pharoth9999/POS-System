import type { Paginated, Supplier, SupplierQuery } from '@/types'

import { api } from './api'

/** backend: modules/suppliers/suppliers.controller.ts. Used to select a purchase supplier. */
export const supplierService = {
  async list(query: SupplierQuery = {}): Promise<Paginated<Supplier>> {
    const { data } = await api.get<Paginated<Supplier>>('/suppliers', { params: query })
    return data
  },

  async active(): Promise<Supplier[]> {
    const first = await this.list({ page: 1, limit: 100 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.list({ page: index + 2, limit: 100 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items).filter((supplier) => supplier.isActive)
  },
}

import type {
  CreateSupplierRequest,
  Paginated,
  Supplier,
  SupplierListItem,
  SupplierQuery,
  UpdateSupplierRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/suppliers/suppliers.controller.ts. The Suppliers page and the stock-in supplier list. */
export const supplierService = {
  async list(query: SupplierQuery = {}): Promise<Paginated<SupplierListItem>> {
    const { data } = await api.get<Paginated<SupplierListItem>>('/suppliers', { params: query })
    return data
  },

  /** Every active supplier (all pages), for the stock-in purchase dropdown. */
  async active(): Promise<Supplier[]> {
    const query = { isActive: true, limit: 100 }
    const first = await this.list({ ...query, page: 1 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.list({ ...query, page: index + 2 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  },

  async create(body: CreateSupplierRequest): Promise<Supplier> {
    const { data } = await api.post<Supplier>('/suppliers', body)
    return data
  },

  async update(id: string, body: UpdateSupplierRequest): Promise<Supplier> {
    const { data } = await api.patch<Supplier>(`/suppliers/${id}`, body)
    return data
  },

  /** 409 when a purchase names the supplier: deactivate it instead. */
  async remove(id: string): Promise<void> {
    await api.delete(`/suppliers/${id}`)
  },
}

import type { Paginated, StockLevel, StockQuery } from '@/types'

import { api } from './api'

/** backend: modules/stock/stock.controller.ts (reading: any logged-in user) */
export const stockService = {
  /** Balances with held and available amounts: ?location_id=&search=&page=&limit= */
  async levels(query: StockQuery = {}): Promise<Paginated<StockLevel>> {
    const { data } = await api.get<Paginated<StockLevel>>('/stock', { params: query })
    return data
  },

  /**
   * Every stock row at one location (all pages of 100, the API's maximum). For screens that
   * filter and count in the browser, like the transfer request page.
   */
  async allLevels(locationId: string): Promise<StockLevel[]> {
    const first = await this.levels({ location_id: locationId, page: 1, limit: 100 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.levels({ location_id: locationId, page: index + 2, limit: 100 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  },
}

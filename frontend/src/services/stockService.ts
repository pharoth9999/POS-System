import type {
  Paginated,
  ProductStock,
  ProductStockQuery,
  StockChangeResult,
  StockInRequest,
  StockLevel,
  StockOutRequest,
  StockQuery,
} from '@/types'

import { api } from './api'

/** backend: modules/stock/stock.controller.ts */
export const stockService = {
  /** Balances with held and available amounts: GET /stock?location_id=&search=&page=&limit= */
  async levels(query: StockQuery = {}): Promise<Paginated<StockLevel>> {
    const { data } = await api.get<Paginated<StockLevel>>('/stock', { params: query })
    return data
  },

  /** Products and live balances at a location: GET /stock/products. */
  async products(query: ProductStockQuery): Promise<Paginated<ProductStock>> {
    const { data } = await api.get<Paginated<ProductStock>>('/stock/products', { params: query })
    return data
  },

  async allProducts(locationId: string): Promise<ProductStock[]> {
    const first = await this.products({ locationId, isActive: true, page: 1, limit: 100 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.products({ locationId, isActive: true, page: index + 2, limit: 100 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  },

  /** Every stock balance row at one location, across all API pages. */
  async allLevels(locationId: string): Promise<StockLevel[]> {
    const first = await this.levels({ location_id: locationId, page: 1, limit: 100 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.levels({ location_id: locationId, page: index + 2, limit: 100 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  },

  async stockIn(body: StockInRequest): Promise<StockChangeResult> {
    const { data } = await api.post<StockChangeResult>('/stock/in', body)
    return data
  },

  async stockOut(body: StockOutRequest): Promise<StockChangeResult> {
    const { data } = await api.post<StockChangeResult>('/stock/out', body)
    return data
  },
}

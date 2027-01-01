import type {
  LocationStockSummary,
  Paginated,
  ProductStock,
  ProductStockQuery,
  StockChangeResult,
  StockInHistoryDetail,
  StockInHistoryEntry,
  StockInHistoryQuery,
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

  /** Per active location: products held and units on hand, counted in SQL: GET /stock/summary. */
  async summary(): Promise<LocationStockSummary[]> {
    const { data } = await api.get<LocationStockSummary[]>('/stock/summary')
    return data
  },

  /** Products and live balances at a location: GET /stock/products. */
  async products(query: ProductStockQuery): Promise<Paginated<ProductStock>> {
    const { data } = await api.get<Paginated<ProductStock>>('/stock/products', { params: query })
    return data
  },

  /**
   * Every page of GET /stock/products at one location. By default only the products it holds
   * (a stock row there, even at 0, inactive ones included): the same ones GET /stock/summary counts.
   * Stock in passes `{ isActive: true }` instead, to offer every product, including ones never stocked there.
   */
  async allProducts(
    locationId: string,
    filters: Pick<ProductStockQuery, 'stocked' | 'isActive'> = { stocked: true },
  ): Promise<ProductStock[]> {
    const query = { locationId, ...filters, limit: 100 }
    const first = await this.products({ ...query, page: 1 })
    const rest = await Promise.all(
      Array.from({ length: first.meta.totalPages - 1 }, (_, index) =>
        this.products({ ...query, page: index + 2 }),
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

  /** Stock ins (one entry per purchase or adjustment), newest first: GET /stock/in-history. */
  async inHistory(query: StockInHistoryQuery = {}): Promise<Paginated<StockInHistoryEntry>> {
    const { data } = await api.get<Paginated<StockInHistoryEntry>>('/stock/in-history', { params: query })
    return data
  },

  /** One stock in with every product line: GET /stock/in-history/:id. */
  async inHistoryEntry(id: string): Promise<StockInHistoryDetail> {
    const { data } = await api.get<StockInHistoryDetail>(`/stock/in-history/${id}`)
    return data
  },

  /** Reverses a stock in and removes it from history: DELETE /stock/in-history/:id (409 once used). */
  async deleteStockIn(id: string): Promise<void> {
    await api.delete(`/stock/in-history/${id}`)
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

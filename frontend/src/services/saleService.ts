import type { Paginated, SaleCreateRequest, SaleReceipt, SaleSummary, SalesQuery } from '@/types'
import type { SaleDetail, SalesTotals } from '@/types/sale'
import { api } from './api'

export const saleService = {
  async create(body: SaleCreateRequest): Promise<SaleReceipt> {
    return (await api.post<SaleReceipt>('/sales', body)).data
  },
  /** Sales, newest first: GET /sales. */
  async list(query: SalesQuery = {}): Promise<Paginated<SaleSummary>> {
    return (await api.get<Paginated<SaleSummary>>('/sales', { params: query })).data
  },
  /** Totals for the same filters: GET /sales/summary. */
  async summary(query: SalesQuery = {}): Promise<SalesTotals> {
    return (await api.get<SalesTotals>('/sales/summary', { params: query })).data
  },
  async get(id: string): Promise<SaleDetail> {
    return (await api.get<SaleDetail>(`/sales/${id}`)).data
  },
}

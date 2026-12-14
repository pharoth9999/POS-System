import type { SaleCreateRequest, SaleReceipt } from '@/types'
import type { SaleDetail } from '@/types/sale'
import { api } from './api'

export const saleService = {
  async create(body: SaleCreateRequest): Promise<SaleReceipt> {
    return (await api.post<SaleReceipt>('/sales', body)).data
  },
  async get(id: string): Promise<SaleDetail> {
    return (await api.get<SaleDetail>(`/sales/${id}`)).data
  },
}

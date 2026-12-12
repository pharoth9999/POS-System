import type { SaleCreateRequest, SaleReceipt } from '@/types'
import { api } from './api'

export const saleService = {
  async create(body: SaleCreateRequest): Promise<SaleReceipt> {
    const { data } = await api.post<SaleReceipt>('/sales', body)
    return data
  },
}

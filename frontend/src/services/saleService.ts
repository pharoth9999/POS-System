import { api } from './api'
import type { SaleDetail } from '@/types/sale'
export const saleService = {
  async get(id: string) {
    return (await api.get<SaleDetail>(`/sales/${id}`)).data
  },
}

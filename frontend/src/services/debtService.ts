import type {
  CreateDebtPaymentRequest,
  DebtPaymentResult,
  Member,
  Paginated,
} from '@/types'

import { api } from './api'

export const debtService = {
  async list(query: { page?: number; limit?: number; search?: string } = {}): Promise<Paginated<Member>> {
    const { data } = await api.get<Paginated<Member>>('/debts', { params: query })
    return data
  },
  async pay(memberId: string, body: CreateDebtPaymentRequest): Promise<DebtPaymentResult> {
    const { data } = await api.post<DebtPaymentResult>(`/members/${memberId}/debt-payments`, body)
    return data
  },
}

import type {
  CreateDebtPaymentRequest,
  DebtPaymentResult,
  DebtSummary,
} from '@/types'
import type { Member, Paginated, PaginationQuery } from '@/types'

import { api } from './api'

export const debtService = {
  async summary(): Promise<DebtSummary> {
    const { data } = await api.get<DebtSummary>('/debts/summary')
    return data
  },
  async list(query: PaginationQuery = {}): Promise<Paginated<Member>> {
    const { data } = await api.get<Paginated<Member>>('/debts', { params: query })
    return data
  },
  async pay(memberId: string, body: CreateDebtPaymentRequest): Promise<DebtPaymentResult> {
    const { data } = await api.post<DebtPaymentResult>(`/members/${memberId}/debt-payments`, body)
    return data
  },
}

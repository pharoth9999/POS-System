import { api } from './api'
import type { MiniUnitProduct, StockStatus } from '@/types'

export interface DateRange {
  from?: string
  to?: string
}
export interface SalesReportQuery extends DateRange {
  groupBy?: 'hour' | 'day' | 'month'
}
export interface SalesReportRow {
  period: string
  salesCount: number
  salesUsd: string
  paidUsd: string
  creditUsd: string
}
export interface ProfitReportRow {
  period: string
  salesUsd: string
  costUsd: string
  profitUsd: string
}
export interface StockReportRow {
  id: string
  locationId: string
  locationCode: string
  locationName: string
  productId: string
  code: string
  nameKm: string
  nameEn: string | null
  quantity: string
  unit?: MiniUnitProduct['unit']
  miniUnit?: MiniUnitProduct['miniUnit']
  miniPerUnit?: number | null
  status: StockStatus
}
export interface DebtReportRow {
  id: string
  code: string
  name: string
  balanceUsd: string
  creditUsd: string
  repaidUsd: string
}
export interface MemberReportRow {
  id: string
  code: string
  name: string
  level: string | null
  salesCount: number
  spendUsd: string
}
export interface MemberLevelSummary {
  level: string | null
  memberCount: number
  spendUsd: string
}
export interface Dashboard {
  date: string
  from: string
  to: string
  salesPaymentsUsd: string
  debtRepaymentsUsd: string
  collectedUsd: string
  newCreditUsd: string
  /** What purchases from suppliers cost in the range (sum of purchases.total_usd). */
  expenditureUsd: string
  outOfStockCount: number
  lowOnlyCount: number
  debtors: Array<{ id: string; name: string; balanceUsd: string }>
  performance: Array<{ period: string; salesUsd: string; profitUsd: string }>
  salesCount: number
  salesUsd: string
  profitUsd: string
  cashUsd: string
  khqrUsd: string
  debtUsd: string
  lowStockCount: number
  lowStock: StockReportRow[]
  topProducts: Array<{
    id: string
    nameKm: string
    nameEn: string | null
    quantity: string
    unit?: MiniUnitProduct['unit']
    miniUnit?: MiniUnitProduct['miniUnit']
    miniPerUnit?: number | null
    salesUsd: string
  }>
  customers: Array<{
    id: string
    receiptNo: string
    createdAt: string
    customerName: string | null
    totalUsd: string
    paymentMethods: string[]
    creditUsd: string
  }>
}
export interface Report<T> extends DateRange {
  groupBy?: string
  rows: T[]
}

export const reportService = {
  async sales(query: SalesReportQuery) {
    return (await api.get<Report<SalesReportRow>>('/reports/sales', { params: query })).data
  },
  async profit(query: SalesReportQuery) {
    return (await api.get<Report<ProfitReportRow>>('/reports/profit', { params: query })).data
  },
  async stock(locationId?: string) {
    return (
      await api.get<{ rows: StockReportRow[] }>('/reports/stock', {
        params: locationId ? { locationId } : {},
      })
    ).data
  },
  async debts(query: DateRange) {
    return (await api.get<Report<DebtReportRow>>('/reports/debts', { params: query })).data
  },
  async members(query: DateRange) {
    return (
      await api.get<
        Report<MemberReportRow> & {
          byLevel: MemberLevelSummary[]
          topSpenders: MemberReportRow[]
        }
      >('/reports/members', { params: query })
    ).data
  },
  async dashboard(query: DateRange & { page?: number; limit?: number } = {}) {
    return (await api.get<Dashboard>('/reports/dashboard', { params: query })).data
  },
  async export(
    name: 'sales' | 'profit' | 'stock' | 'debts' | 'members',
    query: DateRange & { groupBy?: string; locationId?: string },
  ) {
    const { data } = await api.get<Blob>(`/reports/${name}.csv`, {
      params: query,
      responseType: 'blob',
    })
    return data
  },
}

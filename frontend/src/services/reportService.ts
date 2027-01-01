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
  async dashboard(query: DateRange & { page?: number; limit?: number } = {}) {
    return (await api.get<Dashboard>('/reports/dashboard', { params: query })).data
  },
}

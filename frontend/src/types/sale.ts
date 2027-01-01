import type { IsoDateString, MoneyString, PaginationQuery } from './api'

export type SaleCurrency = 'USD' | 'KHR'
export type SaleMethod = 'CASH' | 'KHQR' | 'BANK'

export interface SaleTender {
  method: SaleMethod
  currency: SaleCurrency
  amount: MoneyString
}

export interface SaleCreateRequest {
  locationId: string
  memberId?: string
  customerName?: string
  customerPhone?: string
  /** `mini`: sold by the mini unit. A product may appear once per unit. */
  lines: { productId: string; quantity: string; mini?: boolean }[]
  payments: SaleTender[]
}

export interface SaleReceipt {
  id: string
  receiptNo: string
  locationId: string
  cashierId: string
  /** Full name of the user who rang up the sale. */
  cashierName: string
  memberId: string | null
  customerName: string | null
  customerPhone: string | null
  total: MoneyString
  paidAmount: MoneyString
  creditAmount: MoneyString
  rate: string
  totalKhr: string
  roundingUsd: MoneyString
  status: 'COMPLETED' | 'VOIDED'
  createdAt: IsoDateString
  items: {
    productName: string
    quantity: string
    /** The sold unit's Khmer name, only for a product with a mini unit. */
    unitName?: string | null
    unitPrice: MoneyString
    lineTotal: MoneyString
  }[]
  payments: {
    direction: 'IN' | 'CHANGE'
    currency: SaleCurrency
    amount: MoneyString
    amountUsd: MoneyString
  }[]
}

/** backend: modules/sales/dto/sale-response.dto.ts */
export interface SaleDetail {
  id: string
  receiptNo: string
  createdAt: string
  cashierName: string
  memberName: string | null
  customerName: string | null
  status: 'COMPLETED' | 'VOIDED'
  total: string
  totalKhr: string
  paidAmount: string
  creditAmount: string
  items: Array<{
    id: string
    productName: string
    productCode: string
    quantity: string
    unitName?: string | null
    unitPrice: string
    lineTotal: string
  }>
  payments: Array<{
    id: string
    method: string
    direction: 'IN' | 'CHANGE'
    currency: 'USD' | 'KHR'
    amount: string
    amountUsd: string
  }>
}

/** backend: modules/sales/dto/sale-response.dto.ts (SaleSummaryDto): one row of GET /sales */
/** GET /sales/summary: totals of the filtered sales, voided ones excluded. */
export interface SalesTotals {
  totalUsd: MoneyString
  paidUsd: MoneyString
  creditUsd: MoneyString
  count: number
}

export type SaleSummary = Omit<SaleReceipt, 'items' | 'payments'>

/** backend: modules/sales/dto/sale.dto.ts (SalesQueryDto). `search` is an exact receipt number. */
export interface SalesQuery extends PaginationQuery {
  /** Calendar day in Cambodia, YYYY-MM-DD. */
  date?: string
  /** First and last Cambodia calendar day to include, YYYY-MM-DD. */
  from?: string
  to?: string
  memberId?: string
  cashierId?: string
}

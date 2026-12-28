import type { SaleSummary } from '@/types'
import { money } from '@/utils/money'

export type SaleStatusKind = 'PAID' | 'CREDIT' | 'VOIDED'

/** Voided first, then credit while something was left unpaid. */
export function saleStatus(sale: Pick<SaleSummary, 'status' | 'creditAmount'>): SaleStatusKind {
  if (sale.status === 'VOIDED') return 'VOIDED'
  return money(sale.creditAmount).gt(0) ? 'CREDIT' : 'PAID'
}

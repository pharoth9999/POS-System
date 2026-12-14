import type { IsoDateString, MoneyString } from './api'
import type { SaleCurrency } from './sale'

/**
 * What <ReceiptPrint> renders. Every amount is computed by the backend
 * (or by cartStore before checkout) and arrives here as a string. The
 * receipt only formats values and never calculates them.
 *
 * TODO(sales): align with the sale DTO once backend/src/modules/sales exists.
 */
export interface ReceiptLine {
  code?: string
  name: string
  quantity: string
  unitPrice: MoneyString
  lineTotal: MoneyString
}

export interface Receipt {
  number: string
  issuedAt: IsoDateString
  shopName: string
  shopAddress?: string
  cashierName: string
  memberName?: string
  memberLevel?: string
  customerName?: string
  lines: ReceiptLine[]
  subtotal: MoneyString
  discountPercent: string
  discountAmount: MoneyString
  total: MoneyString
  totalKhr: MoneyString
  payments: { direction: 'IN' | 'CHANGE'; currency: SaleCurrency; amount: MoneyString }[]
  creditAmount: MoneyString
  isCredit: boolean
}

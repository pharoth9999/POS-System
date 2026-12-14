/** backend: modules/sales/dto/sale-response.dto.ts */
export interface SaleDetail {
  id: string
  receiptNo: string
  createdAt: string
  total: string
  paidAmount: string
  creditAmount: string
  items: Array<{
    id: string
    productName: string
    quantity: string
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

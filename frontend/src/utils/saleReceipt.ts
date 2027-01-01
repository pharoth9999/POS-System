import type { Receipt } from '@/types'
import type { SaleDetail } from '@/types/sale'

/**
 * A saved sale as the receipt the POS prints at checkout, for reprinting (`<ReceiptPrint>`).
 * Null for a voided sale: it must not come out looking like a valid receipt.
 */
export function saleReceipt(sale: SaleDetail): Receipt | null {
  if (sale.status === 'VOIDED') return null
  return {
    number: sale.receiptNo,
    issuedAt: sale.createdAt,
    cashierName: sale.cashierName,
    ...(sale.memberName
      ? { memberName: sale.memberName }
      : sale.customerName
        ? { customerName: sale.customerName }
        : {}),
    lines: sale.items.map((item) => ({
      code: item.productCode,
      name: item.productName,
      quantity: item.quantity,
      ...(item.unitName ? { unit: item.unitName } : {}),
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    total: sale.total,
    totalKhr: sale.totalKhr,
    payments: sale.payments.map(({ direction, currency, amount }) => ({
      direction,
      currency,
      amount,
    })),
    creditAmount: sale.creditAmount,
    isCredit: sale.creditAmount !== '0.00',
  }
}

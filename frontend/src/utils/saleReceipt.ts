import type { Receipt } from '@/types'
import type { SaleDetail, SaleReceipt } from '@/types/sale'

/**
 * A saved sale as a printable receipt (`<ReceiptPrint>`). The checkout answer doesn't carry the
 * member's name or the product codes, so the caller passes them.
 */
export function receiptOf(
  sale: SaleReceipt | SaleDetail,
  extra: { memberName?: string | null; memberLevel?: string; codes: (string | undefined)[] },
): Receipt {
  const { memberName, memberLevel, codes } = extra
  return {
    number: sale.receiptNo,
    issuedAt: sale.createdAt,
    cashierName: sale.cashierName,
    ...(memberName
      ? { memberName, ...(memberLevel ? { memberLevel } : {}) }
      : sale.customerName
        ? { customerName: sale.customerName }
        : {}),
    lines: sale.items.map((item, index) => ({
      code: codes[index],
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

/**
 * The receipt of a past sale, for reprinting.
 * Null for a voided sale: it must not come out looking like a valid receipt.
 */
export function saleReceipt(sale: SaleDetail): Receipt | null {
  if (sale.status === 'VOIDED') return null
  return receiptOf(sale, {
    memberName: sale.memberName,
    codes: sale.items.map((item) => item.productCode),
  })
}

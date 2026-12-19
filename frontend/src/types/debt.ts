import type { MemberDebtPayment } from './member'
import type { MoneyString } from './api'

export interface CreateDebtPaymentRequest {
  method: 'CASH' | 'KHQR' | 'BANK'
  currency: 'USD' | 'KHR'
  amount: MoneyString
  note?: string
}

export interface DebtSummary {
  memberCount: number
  outstandingUsd: MoneyString
  paymentCount: number
  paidUsd: MoneyString
}

export interface DebtPaymentResult {
  payment: MemberDebtPayment & { receivedBy: string }
  member: { id: string; code: string; name: string; debtBalance: MoneyString }
  balanceBefore: MoneyString
}

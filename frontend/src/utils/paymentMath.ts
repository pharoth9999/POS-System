import type { SaleCurrency, SaleMethod, SaleTender } from '@/types'

import { money, toMoneyString } from './money'

/** Preview tender and change in both currencies. The API remains authoritative at checkout. */
export function paymentPreview(totalUsd: string, usdTender: string, khrTender: string, rate: string) {
  const receivedUsd = money(usdTender || '0').plus(money(khrTender || '0').div(rate))
  const balanceUsd = money(totalUsd).minus(receivedUsd)
  const changeUsd = balanceUsd.isNegative() ? balanceUsd.negated() : money('0')
  return {
    dueKhr: money(totalUsd).times(rate).toDecimalPlaces(0).toFixed(0),
    changeUsd: toMoneyString(changeUsd),
    changeKhr: money(changeUsd).times(rate).toDecimalPlaces(0).toFixed(0),
    remainingUsd: toMoneyString(balanceUsd.isPositive() ? balanceUsd : money('0')),
  }
}

export interface TenderInput {
  totalUsd: string
  method: SaleMethod
  currency: SaleCurrency
  /** What the cashier typed, in `currency`; '' = nothing yet. */
  amount: string
  rate: string
}

export interface TenderSummary {
  /** The total in the chosen currency: USD money, or whole riel. */
  totalInCurrency: string
  changeUsd: string
  changeKhr: string
  /** Total − received, in USD; '0.00' when paid in full. This is what goes on the member's debt. */
  remainingUsd: string
  amountValid: boolean
  short: boolean
  /** More than the total: change for cash, not allowed for KHQR or bank. */
  overpaid: boolean
  /** The tender to send: none when nothing was received (the whole sale on debt). */
  payments: SaleTender[]
}

const USD_AMOUNT = /^\d+(\.\d{1,2})?$/
const KHR_AMOUNT = /^\d+$/

/**
 * One tender (method + currency + amount) against the sale total, for the payment dialog.
 * The backend recomputes everything at checkout; this only previews it.
 */
export function tenderSummary({ totalUsd, method, currency, amount, rate }: TenderInput): TenderSummary {
  const typed = amount.trim()
  const amountValid = typed === '' || (currency === 'USD' ? USD_AMOUNT : KHR_AMOUNT).test(typed)
  const received = amountValid ? typed : ''
  const preview = paymentPreview(
    totalUsd,
    currency === 'USD' ? received : '',
    currency === 'KHR' ? received : '',
    rate,
  )
  const hasAmount = received !== '' && money(received).gt(0)
  return {
    totalInCurrency: currency === 'USD' ? toMoneyString(money(totalUsd)) : preview.dueKhr,
    changeUsd: preview.changeUsd,
    changeKhr: preview.changeKhr,
    remainingUsd: preview.remainingUsd,
    amountValid,
    short: preview.remainingUsd !== '0.00',
    overpaid: preview.changeUsd !== '0.00',
    payments: hasAmount ? [{ method, currency, amount: toMoneyString(money(received)) }] : [],
  }
}

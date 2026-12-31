import type { MoneyString } from '@/types'
import { money, toMoneyString, toWholeMoneyString } from '@/utils/money'

/** Round amounts a customer is likely to hand over. */
const NOTES = {
  USD: ['5', '10', '20', '50', '100'],
  KHR: ['10000', '20000', '50000', '100000'],
}

/**
 * The amount buttons under "Amount to pay": up to three round amounts below the debt, then the whole
 * debt (in riel at `rate`). A payment can't be more than the debt. Empty for riel without a rate.
 */
export function quickAmounts(
  debtBalance: MoneyString,
  currency: 'USD' | 'KHR',
  rate: string,
): MoneyString[] {
  if (!money(debtBalance).gt(0) || (currency === 'KHR' && !rate)) return []
  const whole =
    currency === 'USD'
      ? toMoneyString(debtBalance)
      : toWholeMoneyString(money(debtBalance).times(rate))
  return [...NOTES[currency].filter((note) => money(note).lt(whole)).slice(-3), whole]
}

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

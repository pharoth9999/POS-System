import type { MemberLevel, MemberSale, MoneyString } from '@/types'
import { money, toMoneyString, ZERO } from '@/utils/money'

/** The next level up and how much more to spend for it; null at the highest level. */
export function nextLevel(
  levels: readonly MemberLevel[],
  totalSpend: MoneyString,
): { level: MemberLevel; remaining: MoneyString } | null {
  const [level] = levels
    .filter((candidate) => money(candidate.minTotalSpend).gt(totalSpend))
    .sort((a, b) => money(a.minTotalSpend).cmp(b.minTotalSpend))
  return level
    ? { level, remaining: toMoneyString(money(level.minTotalSpend).minus(totalSpend)) }
    : null
}

/**
 * How many receipts the debt comes from. Payments aren't tied to a receipt, so they count against
 * the oldest credit first and the debt is what's left on the newest. `sales` is newest first and
 * holds only the recent ones: null when they don't explain the whole debt.
 */
export function unpaidReceiptCount(
  sales: readonly MemberSale[],
  debtBalance: MoneyString,
): number | null {
  let covered = ZERO
  let count = 0
  for (const sale of sales) {
    if (covered.gte(debtBalance)) break
    if (sale.status === 'VOIDED' || !money(sale.creditAmount).gt(0)) continue
    covered = covered.plus(sale.creditAmount)
    count++
  }
  return covered.gte(debtBalance) ? count : null
}

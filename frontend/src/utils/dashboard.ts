import { money } from './money'

export type DashboardPeriod = 'today' | 'yesterday' | 'week' | 'month' | 'custom'
export function cambodiaToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Phnom_Penh' }).format(new Date())
}
export function dashboardRange(period: DashboardPeriod, today = cambodiaToday()) {
  const date = new Date(`${today}T00:00:00Z`)
  const day = (offset: number) => {
    const copy = new Date(date)
    copy.setUTCDate(copy.getUTCDate() + offset)
    return copy.toISOString().slice(0, 10)
  }
  if (period === 'yesterday') return { from: day(-1), to: day(-1) }
  if (period === 'week') return { from: day(-((date.getUTCDay() + 6) % 7)), to: today }
  if (period === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  return { from: today, to: today }
}

/** Decimal values stay exact until the final conversion to SVG coordinates. */
export function performanceGeometry(rows: Array<{ salesUsd: string; profitUsd: string }>) {
  let max = money('1')
  let min = money('0')
  for (const row of rows) {
    for (const value of [row.salesUsd, row.profitUsd]) {
      if (money(value).gt(max)) max = money(value)
      if (money(value).lt(min)) min = money(value)
    }
  }
  const span = max.minus(min)
  const y = (value: string) => money(max).minus(value).div(span).times(150).plus(15).toNumber()
  return {
    zero: y('0'),
    ticks: [max.toFixed(2), max.plus(min).div(2).toFixed(2), min.toFixed(2)],
    bars: rows.map((row) => ({ sales: y(row.salesUsd), profit: y(row.profitUsd) })),
  }
}

/** Use persisted USD equivalents, subtracting change from the original tender method. */
export function paymentBreakdown(sale: import('@/types/sale').SaleDetail) {
  const totals = new Map<string, ReturnType<typeof money>>()
  for (const payment of sale.payments) {
    const value = money(payment.amountUsd)
    const current = totals.get(payment.method) ?? money('0')
    totals.set(
      payment.method,
      payment.direction === 'CHANGE' ? current.minus(value) : current.plus(value),
    )
  }
  if (money(sale.creditAmount).gt(0)) totals.set('CREDIT', money(sale.creditAmount))
  return [...totals]
    .filter(([, amount]) => !amount.isZero())
    .map(([method, amount]) => ({ method, amount: amount.toFixed(2) }))
}

import { money, type MoneyInput, toMoneyString, toWholeMoneyString } from './money'

export type Currency = 'USD' | 'KHR'

export interface FormatMoneyOptions {
  /** BCP 47 locale for digit grouping, e.g. 'km-KH' or 'en-US'. */
  locale?: string
  currency?: Currency
  /** Leave out ".00" on a whole amount ("$500" instead of "$500.00"), e.g. chart axis labels. */
  trimZeroCents?: boolean
  /** Up to 4 decimals instead of rounding to cents, e.g. the cost of one can ($0.325). */
  fine?: boolean
}

/**
 * Formats a money value for display: "$1,234.50" or "៛50,000".
 *
 * decimal.js rounds the value half-up first. Intl.NumberFormat then gets a
 * *string*, which it formats as an exact decimal with no float conversion,
 * so it never rounds again. KHR has no minor unit and is shown without
 * decimals.
 */
export function formatMoney(
  value: MoneyInput,
  { locale = 'km-KH', currency = 'USD', trimZeroCents = false, fine = false }: FormatMoneyOptions = {},
): string {
  let isWhole = currency === 'KHR'
  const exact = fine ? money(value).toFixed(4) : isWhole ? toWholeMoneyString(value) : toMoneyString(value)
  if (trimZeroCents && exact.endsWith('.00')) isWhole = true

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: fine ? 4 : isWhole ? 0 : 2,
  }).format(exact as Intl.StringNumericLiteral)
}

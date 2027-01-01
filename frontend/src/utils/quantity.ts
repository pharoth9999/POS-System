import { Decimal } from 'decimal.js'

import type { MiniUnitProduct, QuantityString } from '@/types'

/**
 * Quantities are decimal(12,3) strings ("30.000"), like money: never Number() them.
 * Same rule as the backend's @IsQuantity(): up to 9 digits, up to 3 decimals.
 */
const PATTERN = /^\d{1,9}(\.\d{1,3})?$/

/** A valid quantity string. `allowZero` for received amounts (nothing arrived). */
export function isQuantity(value: string, { allowZero = false } = {}): boolean {
  const text = value.trim()
  if (!PATTERN.test(text)) return false
  return allowZero || new Decimal(text).gt(0)
}

/** a > b */
export function quantityGreaterThan(a: QuantityString, b: QuantityString): boolean {
  return new Decimal(a).gt(b)
}

/** a < b */
export function quantityLessThan(a: QuantityString, b: QuantityString): boolean {
  return new Decimal(a).lt(b)
}

/** a + b (use −1 via a negative string, e.g. "-1"). Never below 0. */
export function addQuantity(a: QuantityString, b: QuantityString): QuantityString {
  return Decimal.max(new Decimal(a).plus(b), 0).toString()
}

/**
 * A typed quantity held to `max` (e.g. what a shop has in stock). Returns the quantity to keep and
 * whether it had to be lowered; null when the text isn't a quantity (keep the old value).
 */
export function capQuantity(
  value: string,
  max: QuantityString,
): { quantity: QuantityString; capped: boolean } | null {
  if (!isQuantity(value, { allowZero: true })) return null
  const typed = new Decimal(value.trim())
  if (typed.gt(max)) return { quantity: Decimal.max(new Decimal(max), 0).toString(), capped: true }
  return { quantity: typed.toString(), capped: false }
}

/** The unit shown after a quantity: the Khmer name in Khmer; in English the abbreviation, else a name. */
export function unitLabel(
  unit: { nameKm: string; nameEn: string | null; abbreviation: string | null } | null | undefined,
  locale: string,
): string {
  if (!unit) return ''
  if (locale !== 'en') return unit.nameKm
  return unit.abbreviation || unit.nameEn || unit.nameKm
}

/** Sum of quantities, e.g. the units on a transfer. */
export function sumQuantities(values: QuantityString[]): QuantityString {
  return values.reduce((total, value) => total.plus(value), new Decimal(0)).toString()
}

/**
 * "6240.500" → "6,240.5": grouped digits, up to 3 decimals, for display only (never put it in an input).
 * The decimal string is formatted as is, not through a float.
 */
export function formatQuantityGrouped(
  value: QuantityString | null | undefined,
  locale: string,
): string {
  return value == null
    ? '–'
    : new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value as `${number}`)
}

/** "30.000" → "30", "2.500" → "2.5". For display, and for prefilling an input (no grouping). */
export function formatQuantity(value: QuantityString | null | undefined): string {
  return value == null ? '–' : new Decimal(value).toString()
}

type UnitNames = { nameKm: string; nameEn: string | null }

/** A unit's full name: Khmer in Khmer, English when it has one ("Case", not "cs"). */
export function unitName(unit: UnitNames | null | undefined, locale: string): string {
  if (!unit) return ''
  return locale === 'en' ? unit.nameEn || unit.nameKm : unit.nameKm
}

/** 93 cans at 24 per case → 3 cases and 21 cans. Null when the text isn't a quantity. */
export function splitStock(
  quantity: string,
  perUnit: number,
): { main: QuantityString; mini: QuantityString } | null {
  if (!isQuantity(quantity, { allowZero: true })) return null
  const total = new Decimal(quantity.trim())
  const main = total.divToInt(perUnit)
  return { main: main.toString(), mini: total.minus(main.times(perUnit)).toString() }
}

/** 3 cases and 21 cans at 24 per case → 93 cans. An empty box is 0; null when one isn't a quantity. */
export function joinStock(main: string, mini: string, perUnit: number): QuantityString | null {
  const parts = [main.trim() || '0', mini.trim() || '0']
  if (!parts.every((part) => isQuantity(part, { allowZero: true }))) return null
  return new Decimal(parts[0]!).times(perUnit).plus(parts[1]!).toString()
}

/** A quantity sold by the case (or the can, `mini`) in the units stock is counted in. */
export function inStockUnits(
  quantity: QuantityString,
  perUnit: number | null | undefined,
  mini: boolean | undefined,
): QuantityString {
  return mini || !perUnit ? quantity : new Decimal(quantity).times(perUnit).toString()
}

/** How many whole cases a stock of cans makes. */
export function wholeUnits(quantity: QuantityString, perUnit: number): QuantityString {
  return new Decimal(quantity).divToInt(perUnit).toString()
}

/**
 * Stock as people count it: "3 Case + 21 Can" for a product with a mini unit, otherwise only the
 * number, as `formatQuantity()`. Pass `intlLocale` for grouped digits.
 */
export function stockLabel(
  quantity: QuantityString | null | undefined,
  product: MiniUnitProduct,
  locale: string,
  intlLocale?: string,
): string {
  const number = (value: string) =>
    intlLocale ? formatQuantityGrouped(value, intlLocale) : formatQuantity(value)
  const parts =
    quantity != null && product.miniPerUnit && product.miniUnit
      ? splitStock(formatQuantity(quantity), product.miniPerUnit)
      : null
  if (!parts) return quantity == null ? '–' : number(quantity)
  const shown = []
  if (parts.main !== '0') shown.push(`${number(parts.main)} ${unitName(product.unit, locale)}`)
  if (parts.mini !== '0' || parts.main === '0')
    shown.push(`${number(parts.mini)} ${unitName(product.miniUnit, locale)}`)
  return shown.join(' + ')
}

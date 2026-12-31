import { Decimal } from 'decimal.js'

/**
 * Form validators. Each returns an i18n key for the error, or null when the
 * value is valid, so messages follow the current language:
 *
 *   const error = required(form.name) ?? maxLength(200)(form.name)
 *   <BaseInput :error="error && t(error)" />
 *
 * They mirror the backend DTO rules for fast feedback. The backend still
 * validates everything.
 */
export type Validator = (value: unknown) => string | null

const isBlank = (value: unknown) =>
  value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

export const required: Validator = (value) => (isBlank(value) ? 'validation.required' : null)

export const maxLength =
  (max: number): Validator =>
  (value) =>
    typeof value === 'string' && value.length > max ? 'validation.maxLength' : null

/** Non-negative decimal(12,2) as a string: "0", "12", "12.5", "12.50". */
const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/
export const moneyString: Validator = (value) =>
  typeof value === 'string' && value !== '' && !MONEY_PATTERN.test(value)
    ? 'validation.money'
    : null

/**
 * A USD→KHR rate typed by hand: 1,000-10,000 riel, up to 4 decimals (the column's scale). The range
 * is the one the NBC sync accepts, so a slipped digit (407 or 40710) is caught.
 */
export const khrRate: Validator = (value) => {
  if (typeof value !== 'string' || value === '') return null
  if (!/^\d{1,5}(\.\d{1,4})?$/.test(value)) return 'settings.rate.setInvalid'
  const rate = new Decimal(value)
  return rate.lt(1000) || rate.gt(10000) ? 'settings.rate.setInvalid' : null
}

/** Runs validators in order and returns the first error key. */
export const validate = (value: unknown, ...validators: Validator[]): string | null => {
  for (const validator of validators) {
    const error = validator(value)
    if (error) return error
  }
  return null
}

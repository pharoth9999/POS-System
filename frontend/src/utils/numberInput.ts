/**
 * Thousands commas for a number while it's typed: "1213432.5" → "1,213,432.5".
 * Only the whole-number part is grouped; anything that isn't a plain number is left as typed,
 * so validation can still flag it.
 */
export function groupDigits(text: string): string {
  const match = /^(-?)(\d+)(\.\d*)?$/.exec(text)
  if (!match) return text
  const [, sign, whole, fraction = ''] = match
  return sign + whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + fraction
}

/** Removes the commas `groupDigits` added, giving the value to store and send. */
export function ungroupDigits(text: string): string {
  return text.replace(/,/g, '')
}

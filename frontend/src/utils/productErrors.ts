import { toApiError } from '@/services/api'

/** i18n key for a failed product request (list, save, delete). */
export function productErrorKey(error: unknown): string {
  const { status, isNetworkError, messages } = toApiError(error)
  if (status === 400) return 'products.invalid'
  if (status === 404) return 'products.notFound'
  if (status === 409 && messages.some((text) => text.includes('open transfer')))
    return 'products.mini.openTransfer'
  if (status === 409 && messages.some((text) => text.includes('mini unit')))
    return 'products.mini.fixed'
  if (status === 409) return 'products.duplicateSku'
  return isNetworkError ? 'errors.network' : 'errors.unexpected'
}

/** i18n key for a failed image upload or removal. */
export function productImageErrorKey(error: unknown): string {
  const { status } = toApiError(error)
  if (status === 413) return 'products.image.tooLarge'
  if (status === 415) return 'products.image.wrongType'
  if (status === 503) return 'products.image.unavailable'
  return productErrorKey(error)
}

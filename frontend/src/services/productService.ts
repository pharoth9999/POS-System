import type {
  CreateProductRequest,
  Paginated,
  Product,
  ProductExportFormat,
  ProductQuery,
  SetActiveRequest,
  UpdateProductRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/products/products.controller.ts */
export const productService = {
  async list(query: ProductQuery = {}): Promise<Paginated<Product>> {
    const { data } = await api.get<Paginated<Product>>('/products', { params: query })
    return data
  },
  async create(body: CreateProductRequest): Promise<Product> {
    const { data } = await api.post<Product>('/products', body)
    return data
  },
  async update(id: string, body: UpdateProductRequest): Promise<Product> {
    const { data } = await api.patch<Product>(`/products/${id}`, body)
    return data
  },
  async setActive(id: string, body: SetActiveRequest): Promise<Product> {
    const { data } = await api.patch<Product>(`/products/${id}/active`, body)
    return data
  },
  /** Hard delete, only for a product nothing uses (409 otherwise: deactivate it instead). */
  async remove(id: string): Promise<void> {
    await api.delete(`/products/${id}`)
  },
  /** JPEG, PNG or WebP, at most 2 MB (PRODUCT_IMAGE_MAX_BYTES); stored as WebP. */
  async uploadImage(id: string, file: File): Promise<Product> {
    const body = new FormData()
    body.append('file', file)
    // The instance defaults to JSON, which would turn the FormData into JSON. With multipart,
    // the browser fills in the boundary itself.
    const { data } = await api.post<Product>(`/products/${id}/image`, body, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data
  },
  async removeImage(id: string): Promise<Product> {
    const { data } = await api.delete<Product>(`/products/${id}/image`)
    return data
  },
  /** Every product matching the list filters, as products-YYYY-MM-DD.csv / .xlsx. */
  async exportFile(
    format: ProductExportFormat,
    filters: Pick<ProductQuery, 'search' | 'categoryId' | 'isActive'> = {},
  ): Promise<{ blob: Blob; fileName: string }> {
    const response = await api.get<Blob>('/products/export', {
      params: { ...filters, format },
      responseType: 'blob',
    })
    const disposition = String(response.headers['content-disposition'] ?? '')
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `products.${format}`
    return { blob: response.data, fileName }
  },
}

import type {
  CreateProductRequest,
  Paginated,
  Product,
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
}

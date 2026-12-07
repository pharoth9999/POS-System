import type {
  Category,
  CategoryListItem,
  CreateCategoryRequest,
  Paginated,
  CatalogQuery,
  SetActiveRequest,
  UpdateCategoryRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/categories/categories.controller.ts (reading: any logged-in user) */
export const categoryService = {
  async list(query: CatalogQuery = {}): Promise<Paginated<CategoryListItem>> {
    const { data } = await api.get<Paginated<CategoryListItem>>('/categories', { params: query })
    return data
  },
  async create(body: CreateCategoryRequest): Promise<Category> {
    const { data } = await api.post<Category>('/categories', body)
    return data
  },
  async update(id: string, body: UpdateCategoryRequest): Promise<Category> {
    const { data } = await api.patch<Category>(`/categories/${id}`, body)
    return data
  },
  async setActive(id: string, body: SetActiveRequest): Promise<Category> {
    const { data } = await api.patch<Category>(`/categories/${id}/active`, body)
    return data
  },
  /** Unused entries only: 409 when a product uses it (deactivate it instead). */
  async remove(id: string): Promise<void> {
    await api.delete(`/categories/${id}`)
  },
}

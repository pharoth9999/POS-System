import type {
  Category,
  CreateCategoryRequest,
  Paginated,
  PaginationQuery,
  SetActiveRequest,
  UpdateCategoryRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/categories/categories.controller.ts (reading: any logged-in user) */
export const categoryService = {
  async list(query: PaginationQuery = {}): Promise<Paginated<Category>> {
    const { data } = await api.get<Paginated<Category>>('/categories', { params: query })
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
}

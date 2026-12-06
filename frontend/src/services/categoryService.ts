import type { Category, Paginated, PaginationQuery } from '@/types'

import { api } from './api'

/** backend: modules/categories/categories.controller.ts (reading: any logged-in user) */
export const categoryService = {
  async list(query: PaginationQuery = {}): Promise<Paginated<Category>> {
    const { data } = await api.get<Paginated<Category>>('/categories', { params: query })
    return data
  },
}

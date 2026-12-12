import type { IsoDateString } from './api'

/** backend: modules/categories/entities/category.entity.ts */
export interface Category {
  id: string
  nameKm: string
  nameEn: string | null
  isActive: boolean
  createdAt: IsoDateString
  updatedAt: IsoDateString
}

/** backend: modules/categories/dto/category.dto.ts (CreateCategoryDto) */
export interface CreateCategoryRequest {
  nameKm: string
  nameEn?: string
}

/** backend: modules/categories/dto/category.dto.ts (UpdateCategoryDto) */
export type UpdateCategoryRequest = Partial<CreateCategoryRequest>

/** backend: modules/categories/dto/category.dto.ts (CategoryListItemDto), a row of GET /categories */
export interface CategoryListItem extends Category {
  /** Products (active or not) using it. Delete is only allowed at 0. */
  productCount: number
}

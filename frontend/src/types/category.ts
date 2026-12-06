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

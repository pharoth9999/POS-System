import type { BaseEntity, MoneyString, PaginationQuery } from './api'
import type { Category } from './category'
import type { Unit } from './unit'

/** backend: modules/products/dto/product-response.dto.ts (ProductResponseDto) */
export interface Product extends BaseEntity {
  code: string
  nameKm: string
  nameEn: string | null
  categoryId: string
  category: Category
  unitId: string
  unit: Unit
  buyPrice: MoneyString
  sellPrice: MoneyString
  isActive: boolean
  imageUrl: string | null
  thumbnailUrl: string | null
}

/** backend: modules/products/dto/product.dto.ts (ProductListQueryDto) */
export interface ProductQuery extends PaginationQuery {
  categoryId?: string
  isActive?: boolean
}

/** backend: modules/products/dto/product.dto.ts (CreateProductDto) */
export interface CreateProductRequest {
  code: string
  nameKm: string
  nameEn?: string
  categoryId: string
  unitId: string
  buyPrice: MoneyString
  sellPrice: MoneyString
}

/** backend: modules/products/dto/product.dto.ts (UpdateProductDto) */
export type UpdateProductRequest = Partial<CreateProductRequest>

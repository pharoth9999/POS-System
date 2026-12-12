/** backend: modules/units/entities/unit.entity.ts */
export interface Unit {
  id: string
  nameKm: string
  nameEn: string | null
  abbreviation: string | null
  isActive: boolean
}

/** backend: modules/units/dto/unit.dto.ts (CreateUnitDto) */
export interface CreateUnitRequest {
  nameKm: string
  nameEn?: string
  /** Optional; the admin form no longer asks for it. */
  abbreviation?: string
}

/** backend: modules/units/dto/unit.dto.ts (UpdateUnitDto) */
export type UpdateUnitRequest = Partial<CreateUnitRequest>

/** backend: modules/units/dto/unit.dto.ts (UnitListItemDto), a row of GET /units */
export interface UnitListItem extends Unit {
  /** Products (active or not) using it. Delete is only allowed at 0. */
  productCount: number
}

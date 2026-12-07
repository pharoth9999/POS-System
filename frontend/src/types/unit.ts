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
  abbreviation: string
}

/** backend: modules/units/dto/unit.dto.ts (UpdateUnitDto) */
export type UpdateUnitRequest = Partial<CreateUnitRequest>

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Unit } from '../entities/unit.entity.js';
import { CatalogText } from '../../../common/decorators/catalog-text.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';

export class CreateUnitDto {
  @ApiProperty({ maxLength: 50 })
  @CatalogText(50)
  nameKm: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @Optional()
  @CatalogText(50)
  nameEn?: string;

  /** Optional since 2026-12-11: the admin screens no longer ask for it; quantities fall back to the unit name. */
  @ApiPropertyOptional({ maxLength: 16 })
  @Optional()
  @CatalogText(16)
  abbreviation?: string;
}

export class UpdateUnitDto {
  @ApiPropertyOptional({ maxLength: 50 })
  @Optional()
  @CatalogText(50)
  nameKm?: string;

  @ApiPropertyOptional({ maxLength: 50 })
  @Optional()
  @CatalogText(50)
  nameEn?: string;

  @ApiPropertyOptional({ maxLength: 16 })
  @Optional()
  @CatalogText(16)
  abbreviation?: string;
}

/** A row of GET /units: the unit plus how many products use it. */
export class UnitListItemDto extends Unit {
  @ApiProperty({
    example: 12,
    description:
      'Products (active or not) using it. Delete is only allowed at 0.',
  })
  productCount: number;
}

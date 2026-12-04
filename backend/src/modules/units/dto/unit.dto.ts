import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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

  @ApiProperty({ maxLength: 16 })
  @CatalogText(16)
  abbreviation: string;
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

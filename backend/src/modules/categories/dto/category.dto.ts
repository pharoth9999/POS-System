import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Category } from '../entities/category.entity.js';
import { CatalogText } from '../../../common/decorators/catalog-text.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';

export class CreateCategoryDto {
  @ApiProperty({ maxLength: 100 })
  @CatalogText(100)
  nameKm: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @Optional()
  @CatalogText(100)
  nameEn?: string;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @Optional()
  @CatalogText(100)
  nameKm?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @Optional()
  @CatalogText(100)
  nameEn?: string;
}

/** A row of GET /categories: the category plus how many products use it. */
export class CategoryListItemDto extends Category {
  @ApiProperty({
    example: 12,
    description:
      'Products (active or not) using it. Delete is only allowed at 0.',
  })
  productCount: number;
}

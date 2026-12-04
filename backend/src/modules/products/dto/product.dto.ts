import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn } from 'class-validator';
import { CatalogText } from '../../../common/decorators/catalog-text.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { IsMoneyAmount } from '../../../common/validators/decimal-string.validator.js';
import { IsId } from '../../../common/validators/is-id.validator.js';

const PRICE_DOC = {
  example: '12.50',
  description:
    'USD as a string, >= 0, at most 2 decimals. JSON numbers are rejected.',
};

export class CreateProductDto {
  @ApiProperty({
    maxLength: 50,
    example: '8850999320014',
    description: 'Code or barcode, unique',
  })
  @CatalogText(50)
  code: string;

  @ApiProperty({ maxLength: 200, example: 'ឆ្នាំងបាយ Sharp 1.8L' })
  @CatalogText(200)
  nameKm: string;

  @ApiPropertyOptional({ maxLength: 200, example: 'Sharp rice cooker 1.8L' })
  @Optional()
  @CatalogText(200)
  nameEn?: string;

  @ApiProperty({ example: '1', description: 'An active category' })
  @IsId()
  categoryId: string;

  @ApiProperty({ example: '1', description: 'An active unit' })
  @IsId()
  unitId: string;

  @ApiProperty(PRICE_DOC)
  @IsMoneyAmount()
  buyPrice: string;

  @ApiProperty(PRICE_DOC)
  @IsMoneyAmount()
  sellPrice: string;
}

/** Every field is optional, but at least one must be sent. Status changes use PATCH /:id/active. */
export class UpdateProductDto {
  @ApiPropertyOptional({ maxLength: 50 })
  @Optional()
  @CatalogText(50)
  code?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @Optional()
  @CatalogText(200)
  nameKm?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @Optional()
  @CatalogText(200)
  nameEn?: string;

  @ApiPropertyOptional({ example: '1' })
  @Optional()
  @IsId()
  categoryId?: string;

  @ApiPropertyOptional({ example: '1' })
  @Optional()
  @IsId()
  unitId?: string;

  @ApiPropertyOptional(PRICE_DOC)
  @Optional()
  @IsMoneyAmount()
  buyPrice?: string;

  @ApiPropertyOptional(PRICE_DOC)
  @Optional()
  @IsMoneyAmount()
  sellPrice?: string;
}

/** `?search=&categoryId=&isActive=&page=&limit=` */
export class ProductListQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: '1' })
  @Optional()
  @IsId()
  categoryId?: string;

  @ApiPropertyOptional({
    description:
      'true = active only (the POS), false = inactive only. Left out = both.',
  })
  @Optional()
  // Query values are strings, and implicit conversion would turn "false" into true.
  @Transform(({ obj }: { obj: { isActive?: unknown } }) =>
    obj.isActive === 'true'
      ? true
      : obj.isActive === 'false'
        ? false
        : obj.isActive,
  )
  @IsBoolean()
  isActive?: boolean;
}

/** The filters shared by the list and the export. */
export type ProductFilters = Pick<
  ProductListQueryDto,
  'search' | 'categoryId' | 'isActive'
>;

export const EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

/** `?format=xlsx&search=&categoryId=&isActive=`: the list filters, no paging. */
export class ProductExportQueryDto extends PickType(ProductListQueryDto, [
  'search',
  'categoryId',
  'isActive',
] as const) {
  @ApiProperty({ enum: EXPORT_FORMATS, example: 'xlsx' })
  @IsIn(EXPORT_FORMATS)
  format: ExportFormat;
}

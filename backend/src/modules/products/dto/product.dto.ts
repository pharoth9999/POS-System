import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { BooleanQuery } from '../../../common/decorators/boolean-query.decorator.js';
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

/** The smaller unit a product is also sold in. */
export class MiniUnitDto {
  @ApiProperty({ example: '2', description: 'An active unit, not the main one' })
  @IsId()
  unitId: string;

  @ApiProperty({
    example: 24,
    minimum: 2,
    maximum: 100000,
    description:
      'Mini units in one main unit. Fixed once the product has stock or sales.',
  })
  // Keep the raw JSON value: implicit conversion would turn "24" into 24.
  @Transform(({ obj }: { obj: { perUnit: unknown } }) => obj.perUnit)
  @IsInt()
  @Min(2)
  @Max(100_000)
  perUnit: number;

  @ApiProperty({ ...PRICE_DOC, example: '0.50' })
  @IsMoneyAmount()
  sellPrice: string;
}

const MINI_DOC = {
  type: () => MiniUnitDto,
  nullable: true,
  description:
    'The smaller unit it is also sold in. null or left out on create = none; null on update removes it (only while the product is unused).',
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

  @ApiPropertyOptional(MINI_DOC)
  @ValidateIf((dto: CreateProductDto) => dto.mini !== undefined && dto.mini !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => MiniUnitDto)
  mini?: MiniUnitDto | null;

  @ApiPropertyOptional({ maxLength: 500, example: 'Keep chilled' })
  @Optional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(500)
  note?: string;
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

  @ApiPropertyOptional(MINI_DOC)
  @ValidateIf((dto: UpdateProductDto) => dto.mini !== undefined && dto.mini !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => MiniUnitDto)
  mini?: MiniUnitDto | null;

  @ApiPropertyOptional({ maxLength: 500 })
  @Optional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(500)
  note?: string;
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
  @BooleanQuery()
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

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsObject,
  Matches,
  ValidateNested,
} from 'class-validator';
import { CatalogText } from '../../../common/decorators/catalog-text.decorator.js';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { ProductQuantityDto } from '../../../common/dto/product-quantity.dto.js';
import { CurrencyCode } from '../../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../../common/enums/payment-method.enum.js';
import { IsDecimalString } from '../../../common/validators/decimal-string.validator.js';
import { IsId } from '../../../common/validators/is-id.validator.js';

export class SaleLineDto extends ProductQuantityDto {
  @ApiPropertyOptional({
    default: false,
    description:
      'true = sold by the mini unit at its own price (the quantity counts mini units). A product may appear once per unit.',
  })
  @Optional()
  // Keep the raw JSON value: implicit conversion would turn "false" into true.
  @Transform(({ obj }: { obj: { mini: unknown } }) => obj.mini)
  @IsBoolean()
  mini?: boolean;
}

export class TenderDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiProperty({ enum: CurrencyCode })
  @IsEnum(CurrencyCode)
  currency: CurrencyCode;

  @ApiProperty({ example: '5.00' })
  @IsDecimalString({ integerDigits: 12, scale: 2, positive: true })
  amount: string;
}

export class CreateSaleDto {
  @ApiProperty({ description: 'Selling location ID (Shop C)' })
  @IsId()
  locationId: string;

  @ApiPropertyOptional()
  @Optional()
  @IsId()
  memberId?: string;

  @ApiPropertyOptional()
  @Optional()
  @CatalogText(150)
  customerName?: string;

  @ApiPropertyOptional()
  @Optional()
  @CatalogText(30)
  customerPhone?: string;

  @ApiPropertyOptional({ description: 'Alias for memberId' })
  @Optional()
  @IsId()
  member_id?: string;

  @ApiPropertyOptional({ description: 'Alias for customerName' })
  @Optional()
  @CatalogText(150)
  customer_name?: string;

  @ApiPropertyOptional({ description: 'Alias for customerPhone' })
  @Optional()
  @CatalogText(30)
  customer_phone?: string;

  @ApiProperty({ type: [SaleLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => SaleLineDto)
  lines: SaleLineDto[];

  @ApiProperty({
    type: [TenderDto],
    description:
      'Tender received. An empty array represents full member credit.',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => TenderDto)
  payments: TenderDto[];
}

export class SalesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-21',
    description: 'Calendar day in Cambodia',
  })
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  date?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'First Cambodia calendar day to include',
  })
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-21',
    description: 'Last Cambodia calendar day to include',
  })
  @Optional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional()
  @Optional()
  @IsId()
  cashierId?: string;

  @ApiPropertyOptional()
  @Optional()
  @IsId()
  memberId?: string;
}

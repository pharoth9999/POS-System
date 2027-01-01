import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { CurrencyCode } from '../../../common/enums/currency-code.enum.js';
import {
  IsMoneyAmount,
  IsQuantity,
} from '../../../common/validators/decimal-string.validator.js';
import { IsId } from '../../../common/validators/is-id.validator.js';

export enum StockInType {
  /** Bought from a supplier: creates a purchase and STOCK_IN movements. */
  PURCHASE = 'PURCHASE',
  /** A correction or opening stock: ADJUSTMENT movements with a reason. */
  ADJUSTMENT = 'ADJUSTMENT',
}

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class StockInLineDto {
  @ApiProperty({ example: '1' })
  @IsId()
  productId: string;

  @ApiProperty({
    example: '24',
    description:
      "Decimal string > 0, up to 3 decimals, in the product's smallest unit: mini units when it has one (5 cases of 24 = 120)",
  })
  @IsQuantity()
  quantity: string;

  @ApiPropertyOptional({
    example: '0.85',
    description:
      'Cost per main unit (per case, also when the quantity counts cans). PURCHASE: required, in the purchase currency. ADJUSTMENT: optional, USD (defaults to the product buy price).',
  })
  @Optional()
  @IsMoneyAmount(12)
  unitCost?: string;
}

export class StockInDto {
  @ApiProperty({ enum: StockInType })
  @IsEnum(StockInType)
  type: StockInType;

  @ApiProperty({
    example: '1',
    description:
      'Location id: WH_A only (other locations get stock through transfers)',
  })
  @IsId()
  locationId: string;

  @ApiPropertyOptional({ example: '1', description: 'Required for PURCHASE' })
  @ValidateIf(
    (dto: StockInDto) =>
      dto.type === StockInType.PURCHASE || dto.supplierId !== undefined,
  )
  @IsId()
  supplierId?: string;

  @ApiPropertyOptional({
    enum: CurrencyCode,
    default: CurrencyCode.USD,
    description: 'PURCHASE only',
  })
  @Optional()
  @IsIn([CurrencyCode.USD, CurrencyCode.KHR])
  currency?: CurrencyCode;

  @ApiPropertyOptional({
    example: 'Opening stock',
    description: 'Required for ADJUSTMENT',
  })
  @ValidateIf(
    (dto: StockInDto) =>
      dto.type === StockInType.ADJUSTMENT || dto.reason !== undefined,
  )
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional({
    default: true,
    description:
      "PURCHASE only: set each product's buy price to this line's unit cost (in USD), recorded in the price history. false = a one-off price that doesn't change the product.",
  })
  @Optional()
  // Keep the raw JSON value: implicit conversion would turn "false" or "no" into true.
  @Transform(({ obj }: { obj: { updateCost: unknown } }) => obj.updateCost)
  @IsBoolean()
  updateCost?: boolean;

  @ApiProperty({ type: [StockInLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StockInLineDto)
  lines: StockInLineDto[];
}

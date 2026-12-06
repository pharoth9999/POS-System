import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { IsQuantity } from '../../../common/validators/decimal-string.validator.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import { StockOutReason } from '../entities/stock-movement.entity.js';

export class StockOutLineDto {
  @ApiProperty({ example: '1' })
  @IsId()
  productId: string;

  @ApiProperty({
    example: '2',
    description: 'Decimal string > 0; cannot exceed the current balance',
  })
  @IsQuantity()
  quantity: string;
}

export class StockOutDto {
  @ApiProperty({ example: '1', description: 'Location id (not IN_TRANSIT)' })
  @IsId()
  locationId: string;

  @ApiProperty({ enum: StockOutReason })
  @IsEnum(StockOutReason)
  reason: StockOutReason;

  @ApiPropertyOptional({ example: 'Box dropped while unloading' })
  @Optional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note?: string;

  @ApiProperty({ type: [StockOutLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StockOutLineDto)
  lines: StockOutLineDto[];
}

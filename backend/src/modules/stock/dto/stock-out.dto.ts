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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ProductQuantityDto } from '../../../common/dto/product-quantity.dto.js';
import { IsId } from '../../../common/validators/is-id.validator.js';
import { StockOutReason } from '../entities/stock-movement.entity.js';

export class StockOutLineDto extends ProductQuantityDto {}

export class StockOutDto {
  @ApiProperty({
    example: '1',
    description:
      'Location id: WH_A only (other locations get stock through transfers)',
  })
  @IsId()
  locationId: string;

  @ApiProperty({ enum: StockOutReason })
  @IsEnum(StockOutReason)
  reason: StockOutReason;

  @ApiPropertyOptional({
    example: 'Box dropped while unloading',
    description: 'Required when the reason is OTHER',
  })
  // Checked when given (never null), and always for OTHER, which explains nothing by itself.
  @ValidateIf(
    (dto: StockOutDto) =>
      dto.reason === StockOutReason.OTHER || dto.note !== undefined,
  )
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

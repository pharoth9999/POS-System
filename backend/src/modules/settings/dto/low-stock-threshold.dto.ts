import { ApiProperty } from '@nestjs/swagger';
import { IsDecimalString } from '../../../common/validators/decimal-string.validator.js';

export class LowStockThresholdDto {
  @ApiProperty({
    example: '10',
    description: 'Global low-stock threshold; quantities at or below this value alert',
  })
  @IsDecimalString({ integerDigits: 9, scale: 3, positive: false })
  threshold: string;
}

export class LowStockThresholdResponseDto {
  @ApiProperty({ example: '10' })
  threshold: string;
}

import { ApiProperty } from '@nestjs/swagger';
import { IsMoneyAmount } from '../../../common/validators/decimal-string.validator.js';

export class UpdateMemberLevelDto {
  @ApiProperty({
    example: '10000.00',
    description:
      'Minimum lifetime spend in USD (>= 0, up to 10 integer digits and 2 decimals)',
  })
  @IsMoneyAmount()
  minTotalSpend: string;
}

import { ApiProperty } from '@nestjs/swagger';
import { IsQuantity } from '../validators/decimal-string.validator.js';
import { IsId } from '../validators/is-id.validator.js';

export class ProductQuantityDto {
  @ApiProperty({ example: '1' })
  @IsId()
  productId: string;

  @ApiProperty({
    example: '2.500',
    description: 'Positive decimal string, up to three decimal places',
  })
  @IsQuantity()
  quantity: string;
}

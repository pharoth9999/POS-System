import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, MaxLength } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';
import { CurrencyCode } from '../../../common/enums/currency-code.enum.js';
import { PaymentMethod } from '../../../common/enums/payment-method.enum.js';
import { IsDecimalString } from '../../../common/validators/decimal-string.validator.js';

export class DebtListQueryDto extends PaginationQueryDto {}

export class CreateDebtPaymentDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiProperty({ enum: CurrencyCode })
  @IsEnum(CurrencyCode)
  currency: CurrencyCode;

  @ApiProperty({
    example: '5.00',
    description: 'Amount tendered in the selected currency',
  })
  @IsDecimalString({ integerDigits: 12, scale: 2, positive: true })
  amount: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @Optional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  note?: string;
}

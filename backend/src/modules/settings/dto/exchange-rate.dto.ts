import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';
import { Optional } from '../../../common/decorators/optional.decorator.js';
import { IsDecimalString } from '../../../common/validators/decimal-string.validator.js';
import { ExchangeRate, RateSource } from '../entities/exchange-rate.entity.js';

export class CreateExchangeRateDto {
  @ApiProperty({ example: '4100.0000', description: 'KHR per USD' })
  @IsDecimalString({ integerDigits: 8, scale: 4, positive: true })
  rate: string;

  @ApiPropertyOptional({
    example: '2026-12-21T08:00:00+07:00',
    description: 'Defaults to now. Include a time zone.',
  })
  @Optional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/,
  )
  effectiveFrom?: string;
}

/** GET /exchange-rates/current */
export class CurrentRateDto {
  @ApiProperty({
    example: '4073.0000',
    description: 'KHR per USD, used by sales now',
  })
  rate: string;

  @ApiProperty({
    enum: RateSource,
    description: 'MANUAL = entered by a user, NBC = previously imported rate',
  })
  source: RateSource;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '4073.0000',
    description: 'The rate as NBC published it',
  })
  sourceRate: string | null;

  @ApiProperty({ example: '2026-12-11T01:30:00.000Z' })
  effectiveFrom: Date;
}

export class ExchangeRateResponseDto extends OmitType(ExchangeRate, [
  'createdByUser',
] as const) {}

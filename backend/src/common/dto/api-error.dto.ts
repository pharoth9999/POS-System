import { ApiProperty } from '@nestjs/swagger';

/** Swagger model for the body `AllExceptionsFilter` sends for every error. */
export class ApiErrorDto {
  @ApiProperty({ example: 409 })
  statusCode: number;

  @ApiProperty({ example: 'CONFLICT', description: 'HTTP status name' })
  error: string;

  @ApiProperty({
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
    example: 'Not enough stock for P-001: 2.000 available, 5.000 requested',
    description:
      'English text for logs. A 400 from validation is a list of messages.',
  })
  message: string | string[];

  @ApiProperty({ example: '/api/stock/out' })
  path: string;

  @ApiProperty({ format: 'date-time' })
  timestamp: string;
}

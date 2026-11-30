import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';

/** Max bigint is 9223372036854775807 (19 digits). */
const BIGINT_ID = /^[1-9]\d{0,18}$/;
const MAX_BIGINT = 9223372036854775807n;

/**
 * Validates a bigserial id from the URL and keeps it a string, because
 * bigint does not fit in a JS number. Use: @Param('id', ParseIdPipe) id: string
 */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!BIGINT_ID.test(value) || BigInt(value) > MAX_BIGINT) {
      throw new BadRequestException('id must be a positive integer');
    }
    return value;
  }
}

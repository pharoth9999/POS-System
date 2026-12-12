import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';
import { isId } from '../validators/is-id.validator.js';

/**
 * Validates a bigserial id from the URL and keeps it a string, because
 * bigint does not fit in a JS number. Use: @Param('id', ParseIdPipe) id: string
 */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!isId(value)) {
      throw new BadRequestException('id must be a positive integer');
    }
    return value;
  }
}

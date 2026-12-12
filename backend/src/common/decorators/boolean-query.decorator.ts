import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';

/**
 * A boolean query parameter: "true" / "false" only. Query values are strings, and the global
 * pipe's implicit conversion would turn "false" into true, so this maps them itself and lets
 * IsBoolean reject anything else (400). Combine with @Optional().
 */
export function BooleanQuery() {
  return applyDecorators(
    Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
      const value = obj[key];
      return value === 'true' ? true : value === 'false' ? false : value;
    }),
    IsBoolean(),
  );
}

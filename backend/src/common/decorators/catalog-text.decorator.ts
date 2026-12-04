import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

/** Preserve the original JSON type during implicit conversion and trim names before storage. */
export function CatalogText(max: number) {
  return applyDecorators(
    Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
      const value = obj[key];
      return typeof value === 'string' ? value.trim() : value;
    }),
    IsString(),
    Length(1, max),
  );
}

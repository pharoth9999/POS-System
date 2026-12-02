import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiExtraModels,
  ApiOkResponse,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../dto/api-error.dto.js';
import { PaginationMetaDto } from '../dto/pagination.dto.js';

/**
 * Swagger only: documents error responses, all with the `ApiErrorDto` body.
 * `@ApiErrorResponses({ 404: 'Unknown supplier', 409: 'Name already used' })`
 */
export function ApiErrorResponses(errors: Record<number, string>) {
  return applyDecorators(
    ApiExtraModels(ApiErrorDto),
    ...Object.entries(errors).map(([status, description]) =>
      ApiResponse({ status: Number(status), description, type: ApiErrorDto }),
    ),
  );
}

/**
 * Swagger only, for controllers behind the JWT cookie: marks the routes as needing it
 * and documents 401/403. It doesn't check anything; the global guards do.
 */
export function ApiCookieSession() {
  return applyDecorators(
    // 'cookie' is the scheme main.ts registers with addCookieAuth('access_token').
    ApiCookieAuth('cookie'),
    ApiErrorResponses({
      401: 'Not logged in, or the session expired',
      403: 'Logged in, but the role is not allowed',
    }),
  );
}

/** Swagger only: a `paginate()` result, `{ items: Model[], meta }`. */
export function ApiPaginatedResponse(
  model: Type<unknown>,
  description?: string,
) {
  return applyDecorators(
    ApiExtraModels(model, PaginationMetaDto),
    ApiOkResponse({
      description,
      schema: {
        type: 'object',
        required: ['items', 'meta'],
        properties: {
          items: { type: 'array', items: { $ref: getSchemaPath(model) } },
          meta: { $ref: getSchemaPath(PaginationMetaDto) },
        },
      },
    }),
  );
}

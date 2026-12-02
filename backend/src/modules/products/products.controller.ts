import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  type UploadedImage,
} from './product-image.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  /**
   * Upload or replace the product image (multipart field `file`: JPEG, PNG or WebP, max 2 MB).
   * It's stored as WebP: a main image (max 1024 px) and a thumbnail (max 256 px).
   * Replacing an image deletes the old files.
   */
  @Post(':id/image')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    // Kept in memory (the multer default); the size limit stops reading at 2 MB.
    FileInterceptor('file', {
      limits: { fileSize: PRODUCT_IMAGE_MAX_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({
    400: 'Invalid id, no `file` field, or another file field',
    404: 'Unknown product',
    413: 'File larger than 2 MB',
    415: 'Not a JPEG, PNG or WebP image (checked from the file content too)',
    503: 'Image storage is not available',
  })
  uploadImage(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
  ) {
    return this.productsService.setImage(id, file, request.user.id);
  }

  /** Remove the product image and delete its files. A product without an image is returned unchanged. */
  @Delete(':id/image')
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown product' })
  removeImage(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.productsService.removeImage(id, request.user.id);
  }
}

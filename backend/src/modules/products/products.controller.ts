import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiNoContentResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { SetActiveDto } from '../../common/dto/set-active.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import {
  CreateProductDto,
  ProductExportQueryDto,
  ProductListQueryDto,
  UpdateProductDto,
} from './dto/product.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import {
  PRODUCT_IMAGE_MAX_BYTES,
  type UploadedImage,
} from './product-image.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@ApiCookieSession()
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  /** Any logged-in user: the POS lists and searches products. Writes are ADMIN only. */
  @Get()
  @ApiPaginatedResponse(
    ProductResponseDto,
    'Exact code match first, then by Khmer name. Includes inactive products unless isActive is set.',
  )
  @ApiErrorResponses({ 400: 'Invalid list query' })
  list(@Query() query: ProductListQueryDto) {
    return this.productsService.findAll(query);
  }

  /**
   * Download every product matching the list filters as CSV (UTF-8 with BOM, opens in Excel
   * with Khmer intact) or Excel (.xlsx, prices as numbers). The columns match the CSV import.
   */
  @Get('export')
  @Roles(Role.ADMIN)
  @ApiProduces(
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({
    description:
      'The file, as an attachment named products-YYYY-MM-DD.csv / .xlsx',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiErrorResponses({ 400: 'Missing or unknown format, or an invalid filter' })
  async export(@Query() query: ProductExportQueryDto): Promise<StreamableFile> {
    const file = await this.productsService.export(query);
    return new StreamableFile(file.body, {
      type: file.contentType,
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.body.length,
    });
  }

  @Get(':id')
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown product' })
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.productsService.findOne(id);
  }

  @Post()
  @Roles(Role.ADMIN)
  @ApiCreatedResponse({ type: ProductResponseDto })
  @ApiErrorResponses({
    400: 'Invalid body, or unknown/inactive category or unit',
    409: 'Code already exists',
  })
  create(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: CreateProductDto,
  ) {
    return this.productsService.create(dto, request.user.id);
  }

  /** Edit details and prices. A price change is kept in product_price_history. */
  @Patch(':id')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({
    400: 'Invalid id or body, empty body, or unknown/inactive category or unit',
    404: 'Unknown product',
    409: 'Code already exists',
  })
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.productsService.update(id, dto, request.user.id);
  }

  /** Deactivate or reactivate. A product in use can't be deleted, only deactivated, so old sales keep working. */
  @Patch(':id/active')
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({ 400: 'Invalid id or isActive', 404: 'Unknown product' })
  setActive(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: SetActiveDto,
  ) {
    return this.productsService.setActive(id, dto.isActive, request.user.id);
  }

  /**
   * Delete a product nothing uses, with its price history and image. One with sales, purchases,
   * transfers or stock history (409, the message gives the counts) can only be deactivated.
   */
  @Delete(':id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted, with its price history and image files' })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'Unknown product',
    409: 'In use, e.g. "This product has 37 sales and stock history. Mark it inactive instead."',
  })
  remove(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.productsService.remove(id, request.user.id);
  }

  /**
   * Upload or replace the product image (multipart field `file`: JPEG, PNG or WebP, max 2 MB).
   * It's stored as WebP: a main image (max 1024 px) and a thumbnail (max 256 px).
   * Replacing an image deletes the old files.
   */
  @Post(':id/image')
  @Roles(Role.ADMIN)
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
  @Roles(Role.ADMIN)
  @ApiOkResponse({ type: ProductResponseDto })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown product' })
  removeImage(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.productsService.removeImage(id, request.user.id);
  }
}

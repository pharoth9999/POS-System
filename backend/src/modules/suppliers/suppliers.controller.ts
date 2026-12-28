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
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CatalogQueryDto } from '../../common/dto/catalog-query.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { SupplierListItemDto } from './dto/supplier-list-item.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { Supplier } from './entities/supplier.entity.js';
import { SuppliersService } from './suppliers.service.js';

@ApiTags('suppliers')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  /** Suppliers, active and inactive unless `isActive` is given. `search` matches name or code. */
  @Get()
  @ApiPaginatedResponse(SupplierListItemDto, 'Sorted by name')
  @ApiErrorResponses({ 400: 'Invalid page, limit, search or isActive' })
  findAll(@Query() query: CatalogQueryDto) {
    return this.suppliersService.findAll(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: Supplier })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown supplier' })
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.suppliersService.findById(id);
  }

  @Post()
  @ApiCreatedResponse({ type: Supplier })
  @ApiErrorResponses({
    400: 'Invalid body',
    409: 'Another supplier already has this code or name (ignoring case)',
  })
  create(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: CreateSupplierDto,
  ) {
    return this.suppliersService.create(dto, request.user.id);
  }

  /** Change any field. Send `isActive: false` to deactivate. */
  @Patch(':id')
  @ApiOkResponse({ type: Supplier })
  @ApiErrorResponses({
    400: 'Invalid id or body (null is rejected)',
    404: 'Unknown supplier',
    409: 'Another supplier already has this code or name (ignoring case)',
  })
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliersService.update(id, dto, request.user.id);
  }

  /** Delete a supplier no purchase names. One that a purchase names (409) can only be deactivated. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'Unknown supplier',
    409: 'Used by purchases (the message gives the count): deactivate it instead',
  })
  remove(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.suppliersService.remove(id, request.user.id);
  }
}

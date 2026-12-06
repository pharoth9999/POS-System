import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { CreateSupplierDto } from './dto/create-supplier.dto.js';
import { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { Supplier } from './entities/supplier.entity.js';
import { SuppliersService } from './suppliers.service.js';

@ApiTags('suppliers')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  /** All suppliers, active and inactive. `search` matches name or phone. */
  @Get()
  @ApiPaginatedResponse(Supplier, 'Sorted by name')
  @ApiErrorResponses({ 400: 'Invalid page, limit or search' })
  findAll(@Query() query: PaginationQueryDto) {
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
    409: 'A supplier with this name already exists (ignoring case)',
  })
  create(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: CreateSupplierDto,
  ) {
    return this.suppliersService.create(dto, request.user.id);
  }

  /** Change any field. Send `isActive: false` to deactivate (suppliers are never deleted). */
  @Patch(':id')
  @ApiOkResponse({ type: Supplier })
  @ApiErrorResponses({
    400: 'Invalid id or body (null is rejected)',
    404: 'Unknown supplier',
    409: 'A supplier with this name already exists (ignoring case)',
  })
  update(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.suppliersService.update(id, dto, request.user.id);
  }
}

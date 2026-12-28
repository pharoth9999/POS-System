import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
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
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { CreateSaleDto, SalesQueryDto } from './dto/sale.dto.js';
import {
  SaleSummaryDto,
  ReceiptDto,
  SalesSummaryDto,
} from './dto/sale-response.dto.js';
import { SalesService } from './sales.service.js';

@ApiTags('sales')
@ApiCookieSession()
@Controller('sales')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Post()
  @ApiCreatedResponse({ type: ReceiptDto })
  @ApiErrorResponses({
    400: 'Invalid sale or walk-in credit',
    404: 'Unknown location or member',
    409: 'Insufficient available stock or exchange rate unavailable',
  })
  create(@Body() dto: CreateSaleDto, @Req() req: Request & { user: AuthUser }) {
    return this.sales.create(dto, req.user);
  }

  @Get()
  @ApiPaginatedResponse(SaleSummaryDto)
  @ApiErrorResponses({ 400: 'Invalid date, ID or pagination' })
  list(@Query() query: SalesQueryDto) {
    return this.sales.list(query);
  }

  @Get('summary')
  @ApiOkResponse({ type: SalesSummaryDto })
  @ApiErrorResponses({ 400: 'Invalid date or ID' })
  summary(@Query() query: SalesQueryDto) {
    return this.sales.summary(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: ReceiptDto })
  @ApiErrorResponses({ 400: 'Invalid ID', 404: 'Unknown sale' })
  detail(@Param('id', ParseIdPipe) id: string) {
    return this.sales.detail(id);
  }

  @Post(':id/void')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  @ApiOkResponse({ type: ReceiptDto })
  @ApiErrorResponses({
    400: 'Invalid ID',
    404: 'Unknown sale',
    409: 'Already voided or insufficient outstanding member debt',
  })
  void(
    @Param('id', ParseIdPipe) id: string,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.sales.void(id, req.user.id);
  }
}

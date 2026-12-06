import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import type { AuthUser } from '../auth/auth.service.js';
import { StockInDto } from './dto/stock-in.dto.js';
import { StockOutDto } from './dto/stock-out.dto.js';
import { StockQueryDto } from './dto/stock-query.dto.js';
import {
  StockChangeResultDto,
  StockLevelDto,
} from './dto/stock-response.dto.js';
import { StockService } from './stock.service.js';

@ApiTags('stock')
@ApiCookieSession()
@Controller('stock')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  /** Current stock per product per location: ?location_id=&search=&page=&limit= */
  @Get()
  @ApiPaginatedResponse(StockLevelDto, 'Sorted by product name (Khmer), then location')
  @ApiErrorResponses({ 400: 'Invalid location_id, page or limit' })
  findLevels(@Query() query: StockQueryDto) {
    return this.stockService.findLevels(query);
  }

  /** Purchase from a supplier, or an adjustment (e.g. opening stock). */
  @Post('in')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiCreatedResponse({ type: StockChangeResultDto })
  @ApiErrorResponses({
    400: 'Invalid body (e.g. a JSON number instead of a string, missing supplierId/reason/unitCost, a product twice), inactive or IN_TRANSIT location, inactive or unknown product, inactive supplier',
    404: 'Unknown location or supplier',
    409: 'PURCHASE only: no USD to KHR exchange rate set',
  })
  stockIn(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: StockInDto,
  ) {
    return this.stockService.stockIn(dto, request.user.id);
  }

  /** Write stock off: DAMAGED, LOST or OTHER. 409 if a line exceeds the available stock. */
  @Post('out')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiCreatedResponse({ type: StockChangeResultDto, description: 'qtyChange is negative' })
  @ApiErrorResponses({
    400: 'Invalid body, inactive or IN_TRANSIT location, unknown product',
    404: 'Unknown location',
    409: 'A line is more than the available stock (on hand − held for transfer requests). Nothing is changed.',
  })
  stockOut(
    @Req() request: Request & { user: AuthUser },
    @Body() dto: StockOutDto,
  ) {
    return this.stockService.stockOut(dto, request.user.id);
  }
}

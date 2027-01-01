import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { Role } from '../../common/enums/role.enum.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import { StockInDto } from './dto/stock-in.dto.js';
import { StockOutDto } from './dto/stock-out.dto.js';
import {
  ProductStockQueryDto,
  StockInHistoryQueryDto,
  StockQueryDto,
} from './dto/stock-query.dto.js';
import {
  LocationStockSummaryDto,
  ProductStockDto,
  StockChangeResultDto,
  StockInHistoryDetailDto,
  StockInHistoryEntryDto,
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
  @ApiPaginatedResponse(
    StockLevelDto,
    'Sorted by product name (Khmer), then location',
  )
  @ApiErrorResponses({ 400: 'Invalid location_id, page or limit' })
  findLevels(@Query() query: StockQueryDto) {
    return this.stockService.findLevels(query);
  }

  /** Per active location: how many products it holds and every unit on hand, for the stock page cards. */
  @Get('summary')
  @ApiOkResponse({ type: LocationStockSummaryDto, isArray: true })
  summary() {
    return this.stockService.summary();
  }

  /**
   * Products with their stock at one location, for the products and stock pages. Takes the GET /products
   * filters plus stockStatus and stocked, so paging and the total count the filtered rows.
   */
  @Get('products')
  @ApiPaginatedResponse(
    ProductStockDto,
    'Same order as GET /products: exact code match first, then by Khmer name',
  )
  @ApiErrorResponses({
    400: 'Missing or invalid locationId, invalid filter, or an inactive or IN_TRANSIT location',
    404: 'Unknown location',
  })
  findProducts(@Query() query: ProductStockQueryDto) {
    return this.stockService.findProducts(query);
  }

  /** Stock ins, newest first: ?locationId=&type=&supplierId=&search=&page=&limit= */
  @Get('in-history')
  @ApiPaginatedResponse(
    StockInHistoryEntryDto,
    'One row per purchase or adjustment, newest first. search matches any of its products.',
  )
  @ApiErrorResponses({
    400: 'Invalid locationId, type, supplierId, page or limit',
  })
  findStockInHistory(@Query() query: StockInHistoryQueryDto) {
    return this.stockService.findStockInHistory(query);
  }

  /** One stock in with every product line. :id is the entry id from GET /stock/in-history. */
  @Get('in-history/:id')
  @ApiOkResponse({ type: StockInHistoryDetailDto })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'No stock in with this id',
  })
  findStockInEntry(@Param('id', ParseIdPipe) id: string) {
    return this.stockService.findStockInEntry(id);
  }

  /** Deletes a stock in: reverses its quantities and removes it from history. */
  @Delete('in-history/:id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'No stock in with this id',
    409: 'Some of the stock has already been used or is held. Nothing is changed.',
  })
  deleteStockIn(
    @Req() request: Request & { user: AuthUser },
    @Param('id', ParseIdPipe) id: string,
  ) {
    return this.stockService.deleteStockIn(id, request.user.id);
  }

  /** Purchase from a supplier, or an adjustment (e.g. opening stock). */
  @Post('in')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiCreatedResponse({ type: StockChangeResultDto })
  @ApiErrorResponses({
    400: 'Invalid body (e.g. a JSON number instead of a string, missing supplierId/reason/unitCost, a product twice), a location other than WH_A, inactive or unknown product, inactive supplier',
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
  @ApiCreatedResponse({
    type: StockChangeResultDto,
    description: 'qtyChange is negative',
  })
  @ApiErrorResponses({
    400: 'Invalid body, a location other than WH_A, unknown product',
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

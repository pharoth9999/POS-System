import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import {
  CreateTransferDto,
  ReceiveTransferDto,
  ResolveShortageDto,
  TransferListQueryDto,
} from './dto/transfer.dto.js';
import { TransferLine } from './entities/transfer-line.entity.js';
import { Transfer } from './entities/transfer.entity.js';
import { TransfersService } from './transfers.service.js';

type AuthRequest = Request & { user: AuthUser };

/**
 * Stock transfers WH_A → WH_B → SHOP_C (docs/features/transfers.md).
 * ADMIN does everything. CASHIER requests, cancels and receives WH_B → SHOP_C only
 * (checked in the service, because it depends on the route). Anyone logged in can read.
 */
@ApiTags('transfers')
@ApiCookieSession()
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Get()
  @ApiPaginatedResponse(
    Transfer,
    'Newest first, with lines and locations. search matches the code (TRF-2026-0012 or 12) or a product code / name.',
  )
  @ApiErrorResponses({ 400: 'Invalid query' })
  list(@Query() query: TransferListQueryDto) {
    return this.transfers.findAll(query);
  }

  /** Short lines waiting for a decision (resolution PENDING), oldest first. */
  @Get('shortages')
  @Roles(Role.ADMIN)
  @ApiPaginatedResponse(
    TransferLine,
    'Each line includes its transfer and product',
  )
  @ApiErrorResponses({ 400: 'Invalid query' })
  shortages(@Query() query: TransferListQueryDto) {
    return this.transfers.findPendingShortages(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: Transfer })
  @ApiErrorResponses({ 400: 'Invalid id', 404: 'Unknown transfer' })
  findOne(@Param('id', ParseIdPipe) id: string) {
    return this.transfers.findOne(id);
  }

  /** The receiver asks for stock and it ships at once: sender → IN_TRANSIT. Status IN_TRANSIT (no REQUESTED step since 2026-12-11). */
  @Post('requests')
  @ApiCreatedResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid body, a route other than WH_A → WH_B / WH_B → SHOP_C, unknown or inactive product',
    403: 'Cashier on a route other than WH_B → SHOP_C',
    404: 'Unknown location',
    409: "More than the sender's available stock (the message says how much is available)",
  })
  request(@Req() req: AuthRequest, @Body() dto: CreateTransferDto) {
    return this.transfers.request(dto, req.user);
  }

  /** Direct send without a request: sender → IN_TRANSIT now. Status IN_TRANSIT. */
  @Post()
  @Roles(Role.ADMIN)
  @ApiCreatedResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid body, wrong route, unknown or inactive product',
    404: 'Unknown location',
    409: "More than the sender's available stock",
  })
  sendDirect(@Req() req: AuthRequest, @Body() dto: CreateTransferDto) {
    return this.transfers.sendDirect(dto, req.user);
  }

  /** Send a request: exactly the requested quantities go to IN_TRANSIT. */
  @Post(':id/send')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid id',
    404: 'Unknown transfer',
    409: 'Not REQUESTED',
  })
  send(@Req() req: AuthRequest, @Param('id', ParseIdPipe) id: string) {
    return this.transfers.send(id, req.user);
  }

  /** Take a request back before it's sent. Releases the hold. */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid id',
    403: 'Cashier on a route other than WH_B → SHOP_C',
    404: 'Unknown transfer',
    409: 'Not REQUESTED (already sent or cancelled)',
  })
  cancel(@Req() req: AuthRequest, @Param('id', ParseIdPipe) id: string) {
    return this.transfers.cancel(id, req.user);
  }

  /** Confirm receipt: qtyReceived per line; reason (and note for OTHER) on short lines. */
  @Post(':id/receive')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid body, lines missing or repeated, missing reason or note',
    403: 'Cashier on a route other than WH_B → SHOP_C',
    404: 'Unknown transfer',
    409: 'Not IN_TRANSIT, or more arrived than the sender has available for the extra',
  })
  receive(
    @Req() req: AuthRequest,
    @Param('id', ParseIdPipe) id: string,
    @Body() dto: ReceiveTransferDto,
  ) {
    return this.transfers.receive(id, dto, req.user);
  }

  /** Resolve one short line: LOSS (write off) or RETURNED (back to the sender). */
  @Post('lines/:lineId/resolve')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: Transfer })
  @ApiErrorResponses({
    400: 'Invalid id or resolution',
    404: 'Unknown line',
    409: 'The line has no pending shortage',
  })
  resolve(
    @Req() req: AuthRequest,
    @Param('lineId', ParseIdPipe) lineId: string,
    @Body() dto: ResolveShortageDto,
  ) {
    return this.transfers.resolveShortage(lineId, dto, req.user);
  }
}

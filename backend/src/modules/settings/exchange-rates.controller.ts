import {
  Body,
  Controller,
  ForbiddenException,
  Get,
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
import type { AuthUser } from '../auth/auth.service.js';
import {
  CreateExchangeRateDto,
  CurrentRateDto,
  ExchangeRateResponseDto,
} from './dto/exchange-rate.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags('exchange-rates')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('exchange-rates')
export class ExchangeRatesController {
  constructor(private readonly settings: SettingsService) {}

  @Get('current')
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiOkResponse({ type: CurrentRateDto })
  current() {
    return this.settings.currentRate();
  }

  @Get()
  @ApiPaginatedResponse(
    ExchangeRateResponseDto,
    'USD/KHR rate history, newest effective date first',
  )
  @ApiErrorResponses({ 400: 'Invalid pagination' })
  list(@Query() query: PaginationQueryDto) {
    return this.settings.listRates(query);
  }

  @Post()
  @Roles(Role.ADMIN, Role.CASHIER)
  @ApiCreatedResponse({ type: ExchangeRateResponseDto })
  @ApiErrorResponses({
    400: 'Invalid rate or effective date',
    403: 'Only admins can specify an effective date',
    409: 'Duplicate effective date',
  })
  create(
    @Body() dto: CreateExchangeRateDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    if (req.user.role === Role.CASHIER && dto.effectiveFrom !== undefined)
      throw new ForbiddenException('Only admins can specify an effective date');
    return this.settings.appendRate(dto, req.user.id);
  }
}

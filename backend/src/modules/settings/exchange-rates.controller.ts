import {
  Body,
  Controller,
  Get,
  HttpCode,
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
  NbcSyncResponseDto,
} from './dto/exchange-rate.dto.js';
import { NbcRateService } from './nbc-rate.service.js';
import { SettingsService } from './settings.service.js';

@ApiTags('exchange-rates')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('exchange-rates')
export class ExchangeRatesController {
  constructor(
    private readonly settings: SettingsService,
    private readonly nbc: NbcRateService,
  ) {}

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

  /**
   * Fetches the National Bank of Cambodia's rate now and uses it exactly (the same as the
   * twice-daily update). A new rate row only when it changed.
   */
  @Post('sync-nbc')
  @HttpCode(200)
  @ApiOkResponse({ type: NbcSyncResponseDto })
  @ApiErrorResponses({
    502: 'The NBC rate could not be fetched or made no sense; the current rate stays',
  })
  async syncNbc(
    @Req() req: Request & { user: AuthUser },
  ): Promise<NbcSyncResponseDto> {
    const result = await this.nbc.sync(req.user.id);
    return {
      status: result.status,
      nbcDate: result.nbc.date,
      current: await this.settings.currentRate(),
    };
  }

  @Post()
  @ApiCreatedResponse({ type: ExchangeRateResponseDto })
  @ApiErrorResponses({
    400: 'Invalid rate or effective date',
    409: 'Duplicate effective date',
  })
  create(
    @Body() dto: CreateExchangeRateDto,
    @Req() req: Request & { user: AuthUser },
  ) {
    return this.settings.appendRate(dto, req.user.id);
  }
}

import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiCookieSession, ApiErrorResponses } from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import type { AuthUser } from '../auth/auth.service.js';
import { LowStockThresholdDto, LowStockThresholdResponseDto } from './dto/low-stock-threshold.dto.js';
import { SettingsService } from './settings.service.js';

@ApiTags('settings')
@ApiCookieSession()
@Roles(Role.ADMIN)
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('low-stock-threshold')
  @ApiOkResponse({ type: LowStockThresholdResponseDto })
  getLowStockThreshold() {
    return this.settingsService.getLowStockThresholdSetting();
  }

  @Patch('low-stock-threshold')
  @ApiOkResponse({ type: LowStockThresholdResponseDto })
  @ApiErrorResponses({ 400: 'Threshold must be a non-negative decimal string with at most 3 fractional digits' })
  setLowStockThreshold(
    @Body() dto: LowStockThresholdDto,
    @Req() request: Request & { user: AuthUser },
  ) {
    return this.settingsService.setLowStockThreshold(dto.threshold, request.user.id);
  }
}

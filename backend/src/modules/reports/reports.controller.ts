import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import { DashboardQueryDto, SalesReportQueryDto } from './report-query.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('reports')
@ApiCookieSession()
@ApiErrorResponses({ 400: 'Invalid date or report filter' })
@Roles(Role.ADMIN)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('sales')
  @ApiOperation({
    summary: 'Completed sales, paid and credited USD by day or month',
  })
  sales(@Query() query: SalesReportQueryDto) {
    return this.reports.sales(query);
  }

  @Get('dashboard')
  dashboard(@Query() query: DashboardQueryDto) {
    return this.reports.dashboard(query);
  }
}

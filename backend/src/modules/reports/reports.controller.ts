import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { toCsv } from '../../common/csv.js';
import {
  ApiCookieSession,
  ApiErrorResponses,
} from '../../common/decorators/api-docs.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { Role } from '../../common/enums/role.enum.js';
import {
  DashboardQueryDto,
  ReportRangeDto,
  SalesReportQueryDto,
  StockReportQueryDto,
} from './report-query.dto.js';
import { ReportsService } from './reports.service.js';

function csv<Row extends object>(
  name: string,
  rows: Row[],
  columns: Array<keyof Row & string>,
) {
  return new StreamableFile(
    Buffer.from(
      toCsv([
        columns,
        ...rows.map((row) =>
          columns.map((column) => String(row[column] ?? '')),
        ),
      ]),
    ),
    {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${name}.csv"`,
    },
  );
}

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

  @Get('sales.csv')
  async salesCsv(@Query() query: SalesReportQueryDto) {
    return csv('sales', (await this.sales(query)).rows, [
      'period',
      'salesCount',
      'salesUsd',
      'paidUsd',
      'creditUsd',
    ]);
  }

  @Get('profit')
  @ApiOperation({ summary: 'Gross profit using sale-time product costs' })
  profit(@Query() query: SalesReportQueryDto) {
    return this.reports.profit(query);
  }

  @Get('profit.csv')
  async profitCsv(@Query() query: SalesReportQueryDto) {
    return csv('profit', (await this.profit(query)).rows, [
      'period',
      'salesUsd',
      'costUsd',
      'profitUsd',
    ]);
  }

  @Get('stock')
  stock(@Query() query: StockReportQueryDto) {
    return this.reports.stock(query);
  }

  @Get('stock.csv')
  async stockCsv(@Query() query: StockReportQueryDto) {
    return csv('stock', (await this.stock(query)).rows, [
      'locationCode',
      'locationName',
      'code',
      'nameKm',
      'nameEn',
      'quantity',
      'miniPerUnit',
      'status',
    ]);
  }

  @Get('debts')
  @ApiOperation({
    summary:
      'Current outstanding debt with credits and repayments during the selected date range',
  })
  debts(@Query() query: ReportRangeDto) {
    return this.reports.debts(query);
  }

  @Get('debts.csv')
  async debtsCsv(@Query() query: ReportRangeDto) {
    return csv('debts', (await this.debts(query)).rows, [
      'code',
      'name',
      'balanceUsd',
      'creditUsd',
      'repaidUsd',
    ]);
  }

  @Get('members')
  members(@Query() query: ReportRangeDto) {
    return this.reports.members(query);
  }

  @Get('members.csv')
  async membersCsv(@Query() query: ReportRangeDto) {
    return csv('members', (await this.members(query)).rows, [
      'code',
      'name',
      'level',
      'salesCount',
      'spendUsd',
    ]);
  }

  @Get('dashboard')
  dashboard(@Query() query: DashboardQueryDto) {
    return this.reports.dashboard(query);
  }
}

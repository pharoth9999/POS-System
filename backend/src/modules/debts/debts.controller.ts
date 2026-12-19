import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { MemberResponseDto } from '../members/dto/member-response.dto.js';
import { DebtListQueryDto } from './dto/debt-payment.dto.js';
import { DebtsService } from './debts.service.js';

@ApiTags('debts')
@ApiCookieSession()
@Controller('debts')
export class DebtsController {
  constructor(private readonly debtsService: DebtsService) {}

  @Get('summary')
  @ApiOkResponse({
    description: 'Outstanding balance and lifetime debt repayment totals.',
  })
  summary() {
    return this.debtsService.getSummary();
  }

  @Get()
  @ApiPaginatedResponse(
    MemberResponseDto,
    'Members with an outstanding balance, highest balance first.',
  )
  @ApiErrorResponses({ 400: 'Invalid pagination or search query' })
  list(@Query() query: DebtListQueryDto) {
    return this.debtsService.findMembersWithDebt(query);
  }
}

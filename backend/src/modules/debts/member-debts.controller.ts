import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse } from '@nestjs/swagger';
import {
  ApiCookieSession,
  ApiErrorResponses,
  ApiPaginatedResponse,
} from '../../common/decorators/api-docs.decorator.js';
import { ParseIdPipe } from '../../common/pipes/parse-id.pipe.js';
import type { AuthUser } from '../auth/auth.service.js';
import type { Request } from 'express';
import {
  CreateDebtPaymentDto,
  DebtListQueryDto,
} from './dto/debt-payment.dto.js';
import { DebtPayment } from './entities/debt-payment.entity.js';
import { DebtsService } from './debts.service.js';

@ApiCookieSession()
@Controller('members/:memberId')
export class MemberDebtsController {
  constructor(private readonly debts: DebtsService) {}

  @Get('debts')
  @ApiPaginatedResponse(DebtPayment, 'Debt payment history, newest first.')
  @ApiErrorResponses({
    400: 'Invalid member id or query',
    404: 'Unknown member',
  })
  list(
    @Param('memberId', ParseIdPipe) memberId: string,
    @Query() query: DebtListQueryDto,
  ) {
    return this.debts.findMemberPayments(memberId, query);
  }

  @Post('debt-payments')
  @ApiCreatedResponse({
    description: 'Payment recorded and outstanding balance reduced atomically.',
  })
  @ApiErrorResponses({
    400: 'Invalid payment details',
    404: 'Unknown member',
    409: 'No outstanding debt or payment exceeds the balance',
  })
  pay(
    @Req() request: Request & { user: AuthUser },
    @Param('memberId', ParseIdPipe) memberId: string,
    @Body() dto: CreateDebtPaymentDto,
  ) {
    return this.debts.pay(memberId, dto, request.user.id);
  }
}

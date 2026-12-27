import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { type Paginated, paginate } from '../../common/dto/pagination.dto.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { money, toMoneyString } from '../../common/money/money.js';
import { AuditService } from '../audit/audit.service.js';
import { Member } from '../members/entities/member.entity.js';
import { SettingsService } from '../settings/settings.service.js';
import { DebtPayment } from './entities/debt-payment.entity.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { OutboxKind } from '../telegram/entities/telegram-outbox.entity.js';
import type {
  CreateDebtPaymentDto,
  DebtListQueryDto,
} from './dto/debt-payment.dto.js';

@Injectable()
export class DebtsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly telegram: TelegramService,
  ) {}

  async getSummary() {
    const [members, payments] = await Promise.all([
      this.db.query<Array<{ memberCount: string; outstandingUsd: string }>>(
        `SELECT COUNT(*)::text AS "memberCount",
                COALESCE(SUM(debt_balance), 0)::text AS "outstandingUsd"
         FROM members
         WHERE debt_balance > 0 AND deleted_at IS NULL`,
      ),
      this.db.query<Array<{ paymentCount: string; paidUsd: string }>>(
        `SELECT COUNT(*)::text AS "paymentCount",
                COALESCE(SUM(amount_usd), 0)::text AS "paidUsd"
         FROM debt_payments`,
      ),
    ]);
    return {
      memberCount: Number(members[0]?.memberCount ?? 0),
      outstandingUsd: members[0]?.outstandingUsd ?? '0.00',
      paymentCount: Number(payments[0]?.paymentCount ?? 0),
      paidUsd: payments[0]?.paidUsd ?? '0.00',
    };
  }

  async findMembersWithDebt(
    query: DebtListQueryDto,
  ): Promise<Paginated<Member>> {
    const qb = this.db
      .getRepository(Member)
      .createQueryBuilder('member')
      .leftJoinAndSelect('member.level', 'level')
      .where('member.debtBalance > 0')
      .orderBy('member.debtBalance', 'DESC')
      .addOrderBy('member.name', 'ASC')
      .skip(query.skip)
      .take(query.limit);
    const search = query.search?.trim();
    if (search) {
      const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere(
        '(member.name ILIKE :term OR member.code ILIKE :term OR member.phone ILIKE :term)',
        { term },
      );
    }
    return paginate(await qb.getManyAndCount(), query);
  }

  async findMemberPayments(memberId: string, query: DebtListQueryDto) {
    const exists = await this.db.manager.existsBy(Member, { id: memberId });
    if (!exists) throw new NotFoundException(`Member ${memberId} not found`);
    const [items, total] = await this.db.manager.findAndCount(DebtPayment, {
      where: { memberId },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: query.skip,
      take: query.limit,
    });
    return paginate([items, total], query);
  }

  pay(memberId: string, dto: CreateDebtPaymentDto, actor: { id: string; username?: string; full_name?: string }) {
    return this.db.transaction(async (manager) => {
      const member = await manager.findOne(Member, {
        where: { id: memberId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!member) throw new NotFoundException(`Member ${memberId} not found`);
      if (!money(member.debtBalance).gt(0))
        throw new ConflictException('Member has no outstanding debt');

      const rate = await this.settings.getCurrentRate(manager);
      const amountUsd = toMoneyString(
        dto.currency === CurrencyCode.USD
          ? dto.amount
          : money(dto.amount).div(rate.rate),
      );
      if (!money(amountUsd).gt(0))
        throw new BadRequestException('Payment is less than one cent in USD');
      if (money(amountUsd).gt(member.debtBalance))
        throw new ConflictException('Payment exceeds the outstanding balance');

      const nextBalance = toMoneyString(
        money(member.debtBalance).minus(amountUsd),
      );
      const payment = await manager.save(
        manager.create(DebtPayment, {
          memberId,
          method: dto.method,
          currency: dto.currency,
          amount: dto.amount,
          exchangeRateId: rate.id,
          rate: rate.rate,
          amountUsd,
          receivedBy: actor.id,
          note: dto.note?.trim() || null,
        }),
      );
      await manager.update(
        Member,
        { id: memberId },
        { debtBalance: nextBalance },
      );
      await this.audit.record(manager, {
        userId: actor.id,
        action: 'DEBT_PAYMENT',
        entity: 'member',
        entityId: memberId,
        before: { debtBalance: member.debtBalance },
        after: {
          debtBalance: nextBalance,
          paymentId: payment.id,
          amountUsd,
          method: dto.method,
          currency: dto.currency,
          amount: dto.amount,
        },
      });
      await this.telegram.enqueue(manager, OutboxKind.DEBT_PAYMENT, {
        member: member.name,
        memberCode: member.code,
        amount: dto.amount,
        currency: dto.currency,
        amountUsd,
        method: dto.method,
        balanceBefore: member.debtBalance,
        balanceAfter: nextBalance,
        cashier: actor.full_name || actor.username || actor.id,
        note: dto.note?.trim() || null,
        time: payment.createdAt.toISOString(),
      });
      return {
        payment,
        member: {
          id: member.id,
          code: member.code,
          name: member.name,
          debtBalance: nextBalance,
        },
        balanceBefore: member.debtBalance,
      };
    });
  }
}

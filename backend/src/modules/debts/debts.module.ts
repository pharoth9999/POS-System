import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DebtPayment } from './entities/debt-payment.entity.js';
import { DebtsController } from './debts.controller.js';
import { DebtsService } from './debts.service.js';
import { MembersModule } from '../members/members.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { MemberDebtsController } from './member-debts.controller.js';
import { TelegramModule } from '../telegram/telegram.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([DebtPayment]),
    MembersModule,
    SettingsModule,
    AuditModule,
    TelegramModule,
  ],
  controllers: [DebtsController, MemberDebtsController],
  providers: [DebtsService],
  exports: [DebtsService],
})
export class DebtsModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TelegramOutbox } from './entities/telegram-outbox.entity.js';
import { TelegramApi } from './telegram-api.js';
import { TelegramOutboxWorker } from './telegram-outbox.worker.js';
import { TelegramService } from './telegram.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([TelegramOutbox])],
  providers: [TelegramService, TelegramApi, TelegramOutboxWorker],
  exports: [TelegramService],
})
export class TelegramModule {}

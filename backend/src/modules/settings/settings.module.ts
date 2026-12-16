import { ExchangeRatesController } from './exchange-rates.controller.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Setting } from './entities/setting.entity.js';
import { ExchangeRate } from './entities/exchange-rate.entity.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';
import { TelegramModule } from '../telegram/telegram.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Setting, ExchangeRate]),
    TelegramModule,
  ],
  controllers: [SettingsController, ExchangeRatesController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}

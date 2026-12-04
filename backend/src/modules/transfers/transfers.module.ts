import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { ProductsModule } from '../products/products.module.js';
import { StockModule } from '../stock/stock.module.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { Transfer } from './entities/transfer.entity.js';
import { TransferLine } from './entities/transfer-line.entity.js';
import { TransfersController } from './transfers.controller.js';
import { TransfersService } from './transfers.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Transfer, TransferLine]),
    AuditModule,
    LocationsModule,
    ProductsModule,
    StockModule,
    TelegramModule,
  ],
  controllers: [TransfersController],
  providers: [TransfersService],
  exports: [TransfersService],
})
export class TransfersModule {}

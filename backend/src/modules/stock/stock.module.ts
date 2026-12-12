import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { TelegramModule } from '../telegram/telegram.module.js';
import { StockLevel } from './entities/stock-level.entity.js';
import { StockMovement } from './entities/stock-movement.entity.js';
import { Purchase } from './entities/purchase.entity.js';
import { PurchaseLine } from './entities/purchase-line.entity.js';
import { LowStockAlert } from './entities/low-stock-alert.entity.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      StockLevel,
      StockMovement,
      Purchase,
      PurchaseLine,
      LowStockAlert,
    ]),
    AuditModule,
    LocationsModule,
    ProductsModule,
    SettingsModule,
    SuppliersModule,
    TelegramModule,
  ],
  controllers: [StockController],
  providers: [StockService],
  exports: [StockService],
})
export class StockModule {}

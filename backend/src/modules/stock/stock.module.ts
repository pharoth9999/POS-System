import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StockLevel } from './entities/stock-level.entity.js';
import { StockMovement } from './entities/stock-movement.entity.js';
import { Purchase } from './entities/purchase.entity.js';
import { PurchaseLine } from './entities/purchase-line.entity.js';
import { LowStockAlert } from './entities/low-stock-alert.entity.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([StockLevel, StockMovement, Purchase, PurchaseLine, LowStockAlert])],
  controllers: [StockController],
  providers: [StockService],
  exports: [StockService],
})
export class StockModule {}

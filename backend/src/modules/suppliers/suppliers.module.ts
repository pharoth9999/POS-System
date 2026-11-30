import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier } from './entities/supplier.entity.js';

/** Entities only for now; the suppliers feature (controller, service) comes later. */
@Module({
  imports: [TypeOrmModule.forFeature([Supplier])],
})
export class SuppliersModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from './entities/audit-log.entity.js';

/** Entities only for now; writing audit entries comes with the features that need them. */
@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
})
export class AuditModule {}

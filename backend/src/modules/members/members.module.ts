import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { MemberLevel } from './entities/member-level.entity.js';
import { Member } from './entities/member.entity.js';
import { MemberLevelsController } from './member-levels.controller.js';
import { MembersController } from './members.controller.js';
import { MembersService } from './members.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([MemberLevel, Member]), AuditModule],
  controllers: [MembersController, MemberLevelsController],
  providers: [MembersService],
  exports: [MembersService],
})
export class MembersModule {}

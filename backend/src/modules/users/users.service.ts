import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcrypt';
import { ILike, Repository } from 'typeorm';
import { BCRYPT_ROUNDS } from '../../common/constants.js';
import { type Paginated, paginate, PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Role } from '../../common/enums/role.enum.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuditEntryDto, UserActivityQueryDto } from '../audit/dto/user-activity.dto.js';
import { AuditLog } from '../audit/entities/audit-log.entity.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { User } from './entities/user.entity.js';

const USER_DELETE_AFTER_MS = 10 * 24 * 60 * 60 * 1000;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly usersRepo: Repository<User>,
    @InjectRepository(AuditLog) private readonly auditRepo: Repository<AuditLog>,
    private readonly audit: AuditService,
  ) {}

  /** The user's audit trail (404 if there is no such user). See AuditService.findForUser. */
  async activity(id: string, query: UserActivityQueryDto): Promise<Paginated<AuditEntryDto>> {
    await this.findById(id);
    return this.audit.findForUser(id, query);
  }

  async create(dto: CreateUserDto, actorId: string): Promise<User> {
    if (await this.usersRepo.existsBy({ username: dto.username })) {
      throw new ConflictException(`Username "${dto.username}" is already taken`);
    }

    const user = this.usersRepo.create({
      username: dto.username,
      fullName: dto.fullName,
      role: dto.role ?? Role.CASHIER,
      passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
    });
    const saved = await this.usersRepo.save(user);
    await this.writeAudit(actorId, 'CREATE', saved.id, null, this.auditFields(saved));
    return this.findById(saved.id);
  }

  async findAll(query: PaginationQueryDto): Promise<Paginated<User>> {
    const where = query.search
      ? [{ username: ILike(`%${query.search}%`) }, { fullName: ILike(`%${query.search}%`) }]
      : {};
    const result = await this.usersRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: query.skip,
      take: query.limit,
    });
    return paginate(result, query);
  }

  async findById(id: string): Promise<User> {
    const user = await this.usersRepo.findOneBy({ id });
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }

  /**
   * The user that automatic changes (e.g. the daily NBC exchange rate) are recorded under:
   * the oldest active admin. Throws if there is none.
   */
  async systemActorId(): Promise<string> {
    const admin = await this.usersRepo.findOne({
      where: { role: Role.ADMIN, isActive: true },
      order: { id: 'ASC' },
      select: { id: true },
    });
    if (!admin) throw new NotFoundException('No active admin to record automatic changes under');
    return admin.id;
  }

  async update(id: string, dto: UpdateUserDto, actorId: string): Promise<User> {
    const before = await this.findById(id);
    const changes: Partial<User> = {};
    if (dto.fullName !== undefined) changes.fullName = dto.fullName;
    if (dto.role !== undefined) changes.role = dto.role;
    if (Object.keys(changes).length === 0) return before;

    await this.usersRepo.update(id, changes);
    const updated = await this.findById(id);
    await this.writeAudit(actorId, 'UPDATE', id, this.auditFields(before), this.auditFields(updated));
    return updated;
  }

  async setActive(id: string, isActive: boolean, actorId: string): Promise<User> {
    const before = await this.findById(id);
    if (!isActive && id === actorId) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    if (before.isActive === isActive) return before;

    await this.usersRepo.update(id, {
      isActive,
      deactivatedAt: isActive ? null : new Date(),
    });
    const updated = await this.findById(id);
    await this.writeAudit(
      actorId,
      isActive ? 'ACTIVATE' : 'DEACTIVATE',
      id,
      { isActive: before.isActive },
      { isActive: updated.isActive },
    );
    return updated;
  }

  async resetPassword(id: string, newPassword: string, actorId: string): Promise<void> {
    await this.findById(id);
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await this.usersRepo.update(id, { passwordHash });
    await this.writeAudit(actorId, 'RESET_PASSWORD', id, null, { passwordReset: true });
  }

  async remove(id: string, actorId: string): Promise<void> {
    const user = await this.findById(id);
    if (user.isActive || !user.deactivatedAt) {
      throw new BadRequestException('Only deactivated users can be deleted');
    }
    if (Date.now() - user.deactivatedAt.getTime() < USER_DELETE_AFTER_MS) {
      throw new BadRequestException('Users can be deleted after 10 days of deactivation');
    }

    await this.usersRepo.softDelete(id);
    await this.writeAudit(actorId, 'DELETE', id, this.auditFields(user), { deletedAt: new Date() });
  }

  private auditFields(user: User): Record<string, unknown> {
    return {
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      deactivatedAt: user.deactivatedAt,
    };
  }

  private async writeAudit(
    actorId: string,
    action: string,
    entityId: string,
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
  ): Promise<void> {
    const audit = this.auditRepo.create({
      userId: actorId,
      action,
      entity: 'user',
      entityId,
      before,
      after,
    });
    await this.auditRepo.save(audit);
  }
}

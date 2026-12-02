import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  type EntityManager,
  ILike,
  Not,
  Repository,
} from 'typeorm';
import {
  type Paginated,
  paginate,
  PaginationQueryDto,
} from '../../common/dto/pagination.dto.js';
import { AuditService } from '../audit/audit.service.js';
import type { CreateSupplierDto } from './dto/create-supplier.dto.js';
import type { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import { Supplier } from './entities/supplier.entity.js';

@Injectable()
export class SuppliersService {
  constructor(
    @InjectRepository(Supplier)
    private readonly suppliersRepo: Repository<Supplier>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  findAll(query: PaginationQueryDto): Promise<Paginated<Supplier>> {
    const where = query.search
      ? [
          { name: ILike(`%${query.search}%`) },
          { phone: ILike(`%${query.search}%`) },
        ]
      : {};
    return this.suppliersRepo
      .findAndCount({
        where,
        order: { name: 'ASC' },
        skip: query.skip,
        take: query.limit,
      })
      .then((result) => paginate(result, query));
  }

  async findById(id: string): Promise<Supplier> {
    const supplier = await this.suppliersRepo.findOneBy({ id });
    if (!supplier) throw new NotFoundException(`Supplier ${id} not found`);
    return supplier;
  }

  create(dto: CreateSupplierDto, actorId: string): Promise<Supplier> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertNameFree(manager, dto.name);
      const saved = await manager.save(manager.create(Supplier, dto));
      await this.audit.record(manager, {
        userId: actorId,
        action: 'CREATE',
        entity: 'supplier',
        entityId: saved.id,
        after: auditFields(saved),
      });
      return saved;
    });
  }

  update(
    id: string,
    dto: UpdateSupplierDto,
    actorId: string,
  ): Promise<Supplier> {
    return this.dataSource.transaction(async (manager) => {
      const before = await manager.findOneBy(Supplier, { id });
      if (!before) throw new NotFoundException(`Supplier ${id} not found`);
      if (dto.name !== undefined && dto.name !== before.name) {
        await this.assertNameFree(manager, dto.name, id);
      }
      const after = await manager.save(
        manager.merge(Supplier, manager.create(Supplier, before), dto),
      );
      await this.audit.record(manager, {
        userId: actorId,
        action: 'UPDATE',
        entity: 'supplier',
        entityId: id,
        before: auditFields(before),
        after: auditFields(after),
      });
      return after;
    });
  }

  /** For a purchase: the supplier must exist and be active. */
  async getForPurchase(manager: EntityManager, id: string): Promise<Supplier> {
    const supplier = await manager.findOneBy(Supplier, { id });
    if (!supplier) throw new NotFoundException(`Supplier ${id} not found`);
    if (!supplier.isActive)
      throw new BadRequestException(`Supplier "${supplier.name}" is inactive`);
    return supplier;
  }

  private async assertNameFree(
    manager: EntityManager,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await manager.existsBy(Supplier, {
      name: ILike(name.replace(/[\\%_]/g, '\\$&')),
      ...(exceptId ? { id: Not(exceptId) } : {}),
    });
    if (taken) throw new ConflictException(`Supplier "${name}" already exists`);
  }
}

/** Plain snapshot for audit_log (no class instance, no timestamps). */
function auditFields(supplier: Supplier): Record<string, unknown> {
  return {
    name: supplier.name,
    contactName: supplier.contactName,
    phone: supplier.phone,
    telegram: supplier.telegram,
    email: supplier.email,
    address: supplier.address,
    note: supplier.note,
    isActive: supplier.isActive,
  };
}

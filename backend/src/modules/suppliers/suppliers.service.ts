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
import type { CatalogQueryDto } from '../../common/dto/catalog-query.dto.js';
import { type Paginated, paginate } from '../../common/dto/pagination.dto.js';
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

  findAll(query: CatalogQueryDto): Promise<Paginated<Supplier>> {
    const status =
      query.isActive === undefined ? {} : { isActive: query.isActive };
    const where = query.search
      ? [
          { name: ILike(`%${escapeLike(query.search)}%`), ...status },
          { code: ILike(`%${escapeLike(query.search)}%`), ...status },
        ]
      : status;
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
      await this.assertFree(manager, 'code', dto.code);
      await this.assertFree(manager, 'name', dto.name);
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
      if (dto.code !== undefined && dto.code !== before.code) {
        await this.assertFree(manager, 'code', dto.code, id);
      }
      if (dto.name !== undefined && dto.name !== before.name) {
        await this.assertFree(manager, 'name', dto.name, id);
      }
      const after = await manager.save(
        manager.merge<Supplier>(
          Supplier,
          manager.create(Supplier, before),
          dto,
        ),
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

  /** Code and name are each unique, ignoring case: 409 when another supplier has it. */
  private async assertFree(
    manager: EntityManager,
    field: 'code' | 'name',
    value: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await manager.existsBy(Supplier, {
      [field]: ILike(escapeLike(value)),
      ...(exceptId ? { id: Not(exceptId) } : {}),
    });
    if (taken) {
      throw new ConflictException(
        field === 'code'
          ? `Supplier code "${value}" is already used`
          : `Supplier "${value}" already exists`,
      );
    }
  }
}

/** Plain snapshot for audit_log (no class instance, no timestamps). */
function auditFields(supplier: Supplier): Record<string, unknown> {
  return {
    code: supplier.code,
    name: supplier.name,
    isActive: supplier.isActive,
  };
}

/** Match `value` literally in ILIKE (\\, % and _ are wildcards there). */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

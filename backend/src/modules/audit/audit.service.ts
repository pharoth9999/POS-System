import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';
import {
  type Paginated,
  type PaginationQueryDto,
  paginate,
} from '../../common/dto/pagination.dto.js';
import { AUDIT_AREAS, type AuditArea, withoutSecrets } from './audit-areas.js';
import type { ActivityQueryDto } from './dto/activity-query.dto.js';
import type {
  AuditActorDto,
  AuditEntryDto,
  AuditTargetDto,
  UserActivityQueryDto,
} from './dto/user-activity.dto.js';
import { AuditLog } from './entities/audit-log.entity.js';

export interface AuditEntry {
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/**
 * A readable name per audited entity: SQL taking the entity ids ($1) and returning
 * id, code, name, nameEn. Read-only lookups for display; deleted rows are still found
 * (users are soft-deleted). Entities not listed here (auth) get no target.
 */
const TARGET_SQL: Record<string, string> = {
  product: `SELECT id::text AS id, code, name_km AS name, name_en AS "nameEn" FROM products WHERE id = ANY($1::bigint[])`,
  supplier: `SELECT id::text AS id, code, name, NULL AS "nameEn" FROM suppliers WHERE id = ANY($1::bigint[])`,
  member: `SELECT id::text AS id, code, name, NULL AS "nameEn" FROM members WHERE id = ANY($1::bigint[])`,
  member_level: `SELECT id::text AS id, NULL AS code, name, NULL AS "nameEn" FROM member_levels WHERE id = ANY($1::bigint[])`,
  user: `SELECT id::text AS id, username AS code, full_name AS name, NULL AS "nameEn" FROM users WHERE id = ANY($1::bigint[])`,
  sale: `SELECT id::text AS id, receipt_no AS code, NULL AS name, NULL AS "nameEn" FROM sales WHERE id = ANY($1::bigint[])`,
  // A purchase is named by its supplier.
  purchase: `SELECT pu.id::text AS id, s.code, s.name, NULL AS "nameEn"
             FROM purchases pu LEFT JOIN suppliers s ON s.id = pu.supplier_id WHERE pu.id = ANY($1::bigint[])`,
  // The same number the transfer screens show (frontend transferCode()): TRF-<shop year>-<id>.
  transfer: `SELECT id::text AS id,
                    'TRF-' || to_char(created_at AT TIME ZONE 'Asia/Phnom_Penh', 'YYYY') || '-'
                      || lpad(id::text, GREATEST(4, length(id::text)), '0') AS code,
                    NULL AS name, NULL AS "nameEn"
             FROM transfers WHERE id = ANY($1::bigint[])`,
  // Stock in/out and transfer lines are named by their (first) product.
  stock_movement: `SELECT m.id::text AS id, p.code, p.name_km AS name, p.name_en AS "nameEn"
                   FROM stock_movements m JOIN products p ON p.id = m.product_id WHERE m.id = ANY($1::bigint[])`,
  transfer_line: `SELECT l.id::text AS id, p.code, p.name_km AS name, p.name_en AS "nameEn"
                  FROM transfer_lines l JOIN products p ON p.id = l.product_id WHERE l.id = ANY($1::bigint[])`,
};

/** Appends audit_log rows. Pass the transaction's manager so the row commits or rolls back with the change. */
@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog) private readonly logs: Repository<AuditLog>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async record(manager: EntityManager, entry: AuditEntry): Promise<void> {
    await manager.save(
      manager.create(AuditLog, {
        ...entry,
        before: entry.before ?? null,
        after: entry.after ?? null,
      }),
    );
  }

  /**
   * A user's audit trail, newest first. `by`: what they did. `on`: what was done to their
   * account (entity `user`). Each entry gets its actor and a readable target name.
   */
  async findForUser(
    userId: string,
    query: UserActivityQueryDto,
  ): Promise<Paginated<AuditEntryDto>> {
    const qb = this.logs.createQueryBuilder('a');
    if (query.direction === 'on')
      qb.where('a.entity = :entity AND a.entityId = :userId', {
        entity: 'user',
        userId,
      });
    else qb.where('a.userId = :userId', { userId });
    if (query.area) this.inArea(qb, query.area);
    if (query.from) qb.andWhere('a.createdAt >= :from', { from: query.from });
    return this.page(qb, query);
  }

  /** Everyone's audit trail, newest first, filtered by person, area and Cambodia calendar days. */
  async findAll(query: ActivityQueryDto): Promise<Paginated<AuditEntryDto>> {
    const qb = this.logs.createQueryBuilder('a');
    if (query.userId)
      qb.andWhere('a.userId = :userId', { userId: query.userId });
    if (query.area) this.inArea(qb, query.area);
    if (query.from)
      qb.andWhere('a.createdAt >= :fromStart', {
        fromStart: new Date(`${query.from}T00:00:00+07:00`),
      });
    if (query.to)
      qb.andWhere('a.createdAt < :toEnd', {
        toEnd: new Date(
          new Date(`${query.to}T00:00:00+07:00`).getTime() + 86_400_000,
        ),
      });
    return this.page(qb, query);
  }

  private inArea(qb: SelectQueryBuilder<AuditLog>, area: AuditArea): void {
    qb.andWhere('a.entity IN (:...entities)', {
      entities: [...AUDIT_AREAS[area]],
    });
  }

  /** One page of the filtered entries, newest first, with actors, target names and no secrets. */
  private async page(
    qb: SelectQueryBuilder<AuditLog>,
    query: PaginationQueryDto,
  ): Promise<Paginated<AuditEntryDto>> {
    const [logs, total] = await qb
      .orderBy('a.createdAt', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip(query.skip)
      .take(query.limit)
      .getManyAndCount();

    const [actors, targets] = await Promise.all([
      this.actors(logs),
      this.targets(logs),
    ]);
    const items = logs.map((log): AuditEntryDto => ({
      id: log.id,
      createdAt: log.createdAt,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      actor: log.userId ? (actors.get(log.userId) ?? null) : null,
      target: log.entityId
        ? (targets.get(`${log.entity}:${log.entityId}`) ?? null)
        : null,
      before: withoutSecrets(log.before) as Record<string, unknown> | null,
      after: withoutSecrets(log.after) as Record<string, unknown> | null,
    }));
    return paginate([items, total], query);
  }

  /** The people who made these entries, deleted accounts included. */
  private async actors(logs: AuditLog[]): Promise<Map<string, AuditActorDto>> {
    const ids = [
      ...new Set(logs.flatMap((log) => (log.userId ? [log.userId] : []))),
    ];
    if (!ids.length) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT id::text AS id, username, full_name AS "fullName", role FROM users WHERE id = ANY($1::bigint[])`,
      [ids],
    )) as AuditActorDto[];
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Readable names keyed `entity:id`: one query per entity type on the page. */
  private async targets(
    logs: AuditLog[],
  ): Promise<Map<string, AuditTargetDto>> {
    const idsByEntity = new Map<string, Set<string>>();
    for (const log of logs) {
      if (!log.entityId || !TARGET_SQL[log.entity]) continue;
      const ids = idsByEntity.get(log.entity) ?? new Set<string>();
      ids.add(log.entityId);
      idsByEntity.set(log.entity, ids);
    }
    const result = new Map<string, AuditTargetDto>();
    await Promise.all(
      [...idsByEntity].map(async ([entity, ids]) => {
        const rows = (await this.dataSource.query(TARGET_SQL[entity]!, [
          [...ids],
        ])) as Array<AuditTargetDto & { id: string }>;
        for (const { id, ...target } of rows)
          result.set(`${entity}:${id}`, target);
      }),
    );
    return result;
  }
}

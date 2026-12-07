import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  ILike,
  QueryFailedError,
  type EntityManager,
  type EntityTarget,
} from 'typeorm';
import type { CatalogQueryDto } from './dto/catalog-query.dto.js';
import { paginate } from './dto/pagination.dto.js';

/** https://www.postgresql.org/docs/current/errcodes-appendix.html */
const PG_FOREIGN_KEY_VIOLATION = '23503';

export interface CatalogRow {
  id: string;
  nameKm: string;
  nameEn: string | null;
  isActive: boolean;
}

/** What references a catalog entry: products, through one column. Nothing else in the schema does. */
export interface CatalogUsage {
  /** For messages: "This unit is used by 12 products." */
  label: string;
  /** The products column pointing at this catalog. A constant, never user input. */
  productColumn: 'category_id' | 'unit_id';
}

export abstract class CatalogService<
  Fields extends { nameKm: string; nameEn?: string },
> {
  protected constructor(
    private readonly db: DataSource,
    private readonly target: EntityTarget<CatalogRow>,
    private readonly usage: CatalogUsage,
  ) {}

  /** Products per entry id, for the given ids (0 when none). */
  private async productCounts(
    manager: EntityManager,
    ids: string[],
  ): Promise<Map<string, number>> {
    const rows = (await manager.query(
      `SELECT "${this.usage.productColumn}"::text AS "id", count(*)::int AS "count"
       FROM "products" WHERE "${this.usage.productColumn}" = ANY($1::bigint[]) GROUP BY 1`,
      [ids],
    )) as Array<{ id: string; count: number }>;
    const counts = new Map(ids.map((id) => [id, 0]));
    for (const row of rows) counts.set(row.id, row.count);
    return counts;
  }

  async findAll(query: CatalogQueryDto) {
    const term = ILike(`%${query.search ?? ''}%`);
    const status =
      query.isActive === undefined ? {} : { isActive: query.isActive };
    const [rows, total] = await this.db
      .getRepository(this.target)
      .findAndCount({
        where: query.search
          ? [
              { nameKm: term, ...status },
              { nameEn: term, ...status },
            ]
          : status,
        order: { nameKm: 'ASC', id: 'ASC' },
        skip: query.skip,
        take: query.limit,
      });
    // productCount tells the client whether Delete is possible (only when 0).
    const counts = await this.productCounts(
      this.db.manager,
      rows.map((row) => row.id),
    );
    return paginate(
      [
        rows.map((row) =>
          Object.assign(row, { productCount: counts.get(row.id) ?? 0 }),
        ),
        total,
      ],
      query,
    );
  }

  /**
   * For other modules that reference an entry (a product's category or unit): 400 unless it
   * exists and is active. `field` names the request field in the message. Pass the
   * transaction's manager.
   */
  async assertActive(manager: EntityManager, id: string, field: string) {
    const row = await manager.findOneBy(this.target, { id });
    if (!row?.isActive)
      throw new BadRequestException(
        `${field} ${id} doesn't exist or is inactive`,
      );
  }

  create(fields: Fields) {
    const repo = this.db.getRepository(this.target);
    return repo.save(repo.create(fields));
  }

  update(id: string, fields: Partial<Fields> | { isActive: boolean }) {
    if (Object.values(fields).every((value) => value === undefined))
      throw new BadRequestException('Provide at least one field');
    return this.db.transaction(async (manager) => {
      const repo = manager.getRepository(this.target);
      const row = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) throw new NotFoundException('Catalog entry not found');
      return repo.save(repo.merge(row, fields));
    });
  }

  /**
   * Hard-deletes an entry that nothing uses. In this schema only products reference categories
   * and units (active or deactivated products alike, since old sales point at them).
   * One transaction: lock the row (a product being added at the same moment must take a key
   * lock on it too, so the two can't interleave), count its products, refuse with the count
   * (409), or delete. 404 if unknown. The foreign key stays as a last safety net.
   */
  async remove(id: string): Promise<void> {
    const { label } = this.usage;
    try {
      await this.db.transaction(async (manager) => {
        const row = await manager.findOne(this.target, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!row) throw new NotFoundException('Catalog entry not found');
        const count = (await this.productCounts(manager, [id])).get(id) ?? 0;
        if (count > 0)
          throw new ConflictException(
            `This ${label} is used by ${count} ${count === 1 ? 'product' : 'products'}. Deactivate it instead.`,
          );
        await manager.delete(this.target, { id });
      });
    } catch (error) {
      const code =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string }).code
          : undefined;
      if (code === PG_FOREIGN_KEY_VIOLATION)
        throw new ConflictException(
          `This ${label} is used by products. Deactivate it instead.`,
        );
      throw error;
    }
  }
}

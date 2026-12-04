import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource, ILike, type EntityTarget } from 'typeorm';
import { paginate, type PaginationQueryDto } from './dto/pagination.dto.js';

export interface CatalogRow {
  id: string;
  nameKm: string;
  nameEn: string | null;
  isActive: boolean;
}

export abstract class CatalogService<
  Fields extends { nameKm: string; nameEn?: string },
> {
  protected constructor(
    private readonly db: DataSource,
    private readonly target: EntityTarget<CatalogRow>,
  ) {}

  async findAll(query: PaginationQueryDto) {
    const term = ILike(`%${query.search ?? ''}%`);
    return paginate(
      await this.db.getRepository(this.target).findAndCount({
        where: query.search ? [{ nameKm: term }, { nameEn: term }] : {},
        order: { nameKm: 'ASC', id: 'ASC' },
        skip: query.skip,
        take: query.limit,
      }),
      query,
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
}

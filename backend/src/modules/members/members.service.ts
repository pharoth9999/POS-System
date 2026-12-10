import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  Brackets,
  type DataSource,
  type EntityManager,
  In,
  QueryFailedError,
} from 'typeorm';
import {
  type PaginationQueryDto,
  paginate,
} from '../../common/dto/pagination.dto.js';
import { money, toMoneyString } from '../../common/money/money.js';
import { AuditService } from '../audit/audit.service.js';
import { DebtPayment } from '../debts/entities/debt-payment.entity.js';
import { Sale } from '../sales/entities/sale.entity.js';
import type { UpdateMemberLevelDto } from './dto/member-level.dto.js';
import type { CreateMemberDto, UpdateMemberDto } from './dto/member.dto.js';
import { MemberLevel } from './entities/member-level.entity.js';
import {
  formatMemberCode,
  MEMBER_CODE_SEQUENCE,
  Member,
} from './entities/member.entity.js';

const PG_UNIQUE_VIOLATION = '23505';
const DETAIL_HISTORY_LIMIT = 20;
const EDITABLE_FIELDS = ['name', 'phone'] as const;

/** `%` and `_` in a search are literal characters, not LIKE wildcards. */
const likeContains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * Picks the highest member level whose `minTotalSpend` threshold has been reached.
 * Returns `null` when `totalSpend` is below every configured level.
 */
export function resolveMemberLevel(
  totalSpend: string,
  levels: ReadonlyArray<MemberLevel>,
): MemberLevel | null {
  const spend = money(totalSpend);
  let matched: MemberLevel | null = null;
  for (const level of levels) {
    if (spend.lt(level.minTotalSpend)) continue;
    if (
      !matched ||
      money(level.minTotalSpend).gt(matched.minTotalSpend) ||
      (money(level.minTotalSpend).eq(matched.minTotalSpend) &&
        level.sortOrder > matched.sortOrder)
    ) {
      matched = level;
    }
  }
  return matched;
}

/**
 * Validates that `levels` (ordered by `sortOrder` ascending) have strictly
 * increasing `minTotalSpend` thresholds (e.g. Silver < Gold < Diamond).
 * Returns an error message when violated, or `null` when valid.
 */
export function validateMemberLevelOrder(
  levels: ReadonlyArray<Pick<MemberLevel, 'name' | 'minTotalSpend'>>,
): string | null {
  for (let i = 1; i < levels.length; i++) {
    const prev = levels[i - 1]!;
    const curr = levels[i]!;
    if (!money(curr.minTotalSpend).gt(prev.minTotalSpend)) {
      return `${curr.name} threshold must be greater than ${prev.name} (${prev.minTotalSpend})`;
    }
  }
  return null;
}

const MEMBER_RECOMPUTE_BATCH = 1000;

@Injectable()
export class MembersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  /** Lists all member levels ordered by `sortOrder`. */
  listLevels(): Promise<MemberLevel[]> {
    return this.dataSource.manager.find(MemberLevel, {
      order: { sortOrder: 'ASC', id: 'ASC' },
    });
  }

  /**
   * Updates one level's `minTotalSpend` inside a transaction, enforces ascending
   * tier order (Silver < Gold < Diamond), records an audit row, and recomputes
   * `levelId` for every row in `members` using `resolveMemberLevel()`.
   */
  updateLevel(
    id: string,
    dto: UpdateMemberLevelDto,
    actorId: string,
  ): Promise<MemberLevel> {
    return this.dataSource.transaction(async (manager) => {
      const levels = await manager.find(MemberLevel, {
        order: { sortOrder: 'ASC', id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const current = levels.find((level) => level.id === id);
      if (!current) {
        throw new NotFoundException(`Member level ${id} not found`);
      }

      const nextMinTotalSpend = toMoneyString(dto.minTotalSpend);
      if (nextMinTotalSpend === current.minTotalSpend) {
        return current;
      }

      const nextLevels = levels.map((level) =>
        level.id === id
          ? Object.assign(new MemberLevel(), level, {
              minTotalSpend: nextMinTotalSpend,
            })
          : level,
      );
      const orderError = validateMemberLevelOrder(nextLevels);
      if (orderError) {
        throw new BadRequestException(orderError);
      }

      await manager.update(
        MemberLevel,
        { id },
        { minTotalSpend: nextMinTotalSpend },
      );
      await this.audit.record(manager, {
        userId: actorId,
        action: 'UPDATE',
        entity: 'member_level',
        entityId: id,
        before: { minTotalSpend: current.minTotalSpend },
        after: { minTotalSpend: nextMinTotalSpend },
      });

      const members = await manager.find(Member, {
        select: { id: true, totalSpend: true, levelId: true },
        withDeleted: true,
        lock: { mode: 'pessimistic_write' },
      });
      const updatesByLevel = new Map<string | null, string[]>();
      for (const member of members) {
        const nextLevelId =
          resolveMemberLevel(member.totalSpend, nextLevels)?.id ?? null;
        if (member.levelId === nextLevelId) continue;
        const ids = updatesByLevel.get(nextLevelId);
        if (ids) ids.push(member.id);
        else updatesByLevel.set(nextLevelId, [member.id]);
      }

      for (const [levelId, ids] of updatesByLevel) {
        for (let i = 0; i < ids.length; i += MEMBER_RECOMPUTE_BATCH) {
          await manager.update(
            Member,
            { id: In(ids.slice(i, i + MEMBER_RECOMPUTE_BATCH)) },
            { levelId },
          );
        }
      }

      return nextLevels.find((level) => level.id === id)!;
    });
  }

  /**
   * One page of members with their level. `search` matches name, phone, or code
   * anywhere (ILIKE, served by the pg_trgm GIN index on `name`). Exact code or
   * phone matches appear first, then newest members.
   */
  async findAll(query: PaginationQueryDto) {
    const qb = this.dataSource.manager
      .createQueryBuilder(Member, 'm')
      .leftJoinAndSelect('m.level', 'level');

    const search = query.search?.trim();
    if (search) {
      qb.andWhere(
        new Brackets((where) =>
          where
            .where('m.name ILIKE :term')
            .orWhere('m.phone ILIKE :term')
            .orWhere('m.code ILIKE :term'),
        ),
        { term: likeContains(search) },
      )
        .addSelect('(m.code = :exact OR m.phone = :exact)', 'exact_match')
        .setParameter('exact', search)
        .orderBy('exact_match', 'DESC')
        .addOrderBy('m.createdAt', 'DESC')
        .addOrderBy('m.id', 'DESC');
    } else {
      qb.orderBy('m.createdAt', 'DESC').addOrderBy('m.id', 'DESC');
    }

    const [items, total] = await qb
      .offset(query.skip)
      .limit(query.limit)
      .getManyAndCount();
    return paginate([items, total], query);
  }

  /** Member profile with level, recent sales, and recent debt payments. */
  async findById(id: string) {
    const member = await this.dataSource.manager.findOne(Member, {
      where: { id },
      relations: { level: true },
    });
    if (!member) throw new NotFoundException(`Member ${id} not found`);

    const [sales, debtPayments] = await Promise.all([
      this.dataSource.manager.find(Sale, {
        where: { memberId: id },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: DETAIL_HISTORY_LIMIT,
      }),
      this.dataSource.manager.find(DebtPayment, {
        where: { memberId: id },
        order: { createdAt: 'DESC', id: 'DESC' },
        take: DETAIL_HISTORY_LIMIT,
      }),
    ]);

    return Object.assign(member, { sales, debtPayments });
  }

  /** Creates a member with an auto-generated `MBR-xxxxx` code from `member_code_seq`. */
  create(dto: CreateMemberDto, actorId: string) {
    return this.onDuplicatePhone(dto.phone, () =>
      this.dataSource.transaction(async (manager) => {
        const code = await this.nextMemberCode(manager);
        const fields = {
          code,
          name: dto.name,
          phone: dto.phone ?? null,
        };
        const saved = await manager.save(
          manager.create(Member, {
            ...fields,
            createdBy: actorId,
          }),
        );
        await this.audit.record(manager, {
          userId: actorId,
          action: 'CREATE',
          entity: 'member',
          entityId: saved.id,
          after: fields,
        });
        return this.loadWithLevel(manager, saved.id);
      }),
    );
  }

  /** Edits member name or phone inside a row lock and records an `UPDATE` audit entry. */
  update(id: string, dto: UpdateMemberDto, actorId: string) {
    if (Object.values(dto).every((value) => value === undefined)) {
      throw new BadRequestException('Provide at least one field');
    }

    return this.onDuplicatePhone(dto.phone, () =>
      this.dataSource.transaction(async (manager) => {
        const current = await this.lockById(manager, id);
        const changed = EDITABLE_FIELDS.filter(
          (field) => dto[field] !== undefined && dto[field] !== current[field],
        );
        if (!changed.length) return this.loadWithLevel(manager, id);

        const pick = (from: object, fields: readonly string[]) =>
          Object.fromEntries(
            fields.map((field) => [
              field,
              (from as Record<string, unknown>)[field],
            ]),
          );

        await manager.update(Member, { id }, pick(dto, changed));
        await this.audit.record(manager, {
          userId: actorId,
          action: 'UPDATE',
          entity: 'member',
          entityId: id,
          before: pick(current, changed),
          after: pick(dto, changed),
        });
        return this.loadWithLevel(manager, id);
      }),
    );
  }

  /** Soft-deletes a member only when `debtBalance` is 0. */
  remove(id: string, actorId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      const current = await this.lockById(manager, id);
      if (money(current.debtBalance).gt(0)) {
        throw new ConflictException(
          'Members with unpaid debt cannot be deleted',
        );
      }

      await manager.softDelete(Member, id);
      await this.audit.record(manager, {
        userId: actorId,
        action: 'DELETE',
        entity: 'member',
        entityId: id,
        before: {
          code: current.code,
          name: current.name,
          phone: current.phone,
          debtBalance: current.debtBalance,
        },
        after: { deletedAt: new Date() },
      });
    });
  }

  /** Checks that a member exists inside the caller's transaction. */
  async getForSale(manager: EntityManager, id: string): Promise<Member> {
    const member = await manager.findOneBy(Member, { id });
    if (!member) throw new NotFoundException(`Member ${id} not found`);
    return member;
  }

  /**
   * Called by the Sales module inside the checkout transaction: increments `visitCount`,
   * adds `saleTotal` to `totalSpend`, and updates `levelId` from `member_levels`.
   */
  async recordSale(
    manager: EntityManager,
    memberId: string,
    saleTotal: string,
    creditAmount = '0',
  ): Promise<Member> {
    return this.applySale(manager, memberId, saleTotal, creditAmount, 1);
  }

  reverseSale(
    manager: EntityManager,
    memberId: string,
    saleTotal: string,
    creditAmount: string,
  ) {
    return this.applySale(manager, memberId, saleTotal, creditAmount, -1);
  }

  private async applySale(
    manager: EntityManager,
    memberId: string,
    saleTotal: string,
    creditAmount: string,
    visits: 1 | -1,
  ): Promise<Member> {
    // A historical sale can still be voided after a debt-free member was archived.
    const withDeleted = visits === -1;
    const member = await this.lockById(manager, memberId, withDeleted);
    const totalSpend = toMoneyString(
      money(member.totalSpend).plus(money(saleTotal).times(visits)),
    );
    const debtBalance = toMoneyString(
      money(member.debtBalance).plus(money(creditAmount).times(visits)),
    );
    if (money(totalSpend).gte('1e10') || money(debtBalance).gte('1e10')) {
      throw new ConflictException('Sale would exceed the supported member balance');
    }
    if (money(debtBalance).isNegative()) {
      throw new ConflictException(
        'Reversing this credit would make the member debt balance negative',
      );
    }
    const level = resolveMemberLevel(
      totalSpend,
      await manager.find(MemberLevel),
    );
    await manager.update(Member, memberId, {
      visitCount: member.visitCount + visits,
      totalSpend,
      debtBalance,
      levelId: level?.id ?? null,
    });
    return this.loadWithLevel(manager, memberId, withDeleted);
  }

  private async nextMemberCode(manager: EntityManager): Promise<string> {
    const [row] = (await manager.query(
      `SELECT nextval('${MEMBER_CODE_SEQUENCE}')::text AS seq`,
    )) as Array<{ seq: string }>;
    return formatMemberCode(row!.seq);
  }

  private async lockById(
    manager: EntityManager,
    id: string,
    withDeleted = false,
  ): Promise<Member> {
    const member = await manager.findOne(Member, {
      where: { id },
      withDeleted,
      lock: { mode: 'pessimistic_write' },
    });
    if (!member) throw new NotFoundException(`Member ${id} not found`);
    return member;
  }

  private loadWithLevel(
    manager: EntityManager,
    id: string,
    withDeleted = false,
  ): Promise<Member> {
    return manager.findOneOrFail(Member, {
      withDeleted,
      where: { id },
      relations: { level: true },
    });
  }

  private async onDuplicatePhone<T>(
    phone: string | undefined,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const code =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string }).code
          : undefined;
      if (code === PG_UNIQUE_VIOLATION) {
        throw new ConflictException(`Phone "${phone}" is already registered`);
      }
      throw error;
    }
  }
}

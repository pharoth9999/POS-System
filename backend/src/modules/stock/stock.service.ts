import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Decimal } from 'decimal.js';
import { type DataSource, type EntityManager, In } from 'typeorm';
import { type Paginated, paginate } from '../../common/dto/pagination.dto.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import {
  lineTotal,
  money,
  sumMoney,
  toMoneyString,
} from '../../common/money/money.js';
import { stockPerUnit, stockText, toStockQuantity } from '../../common/mini-unit.js';
import { AuditService } from '../audit/audit.service.js';
import type { Location } from '../locations/entities/location.entity.js';
import { LocationsService } from '../locations/locations.service.js';
import type { Product } from '../products/entities/product.entity.js';
import {
  ProductsService,
  UNIT_CONVERSION_REF,
} from '../products/products.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type StockInDto, StockInType } from './dto/stock-in.dto.js';
import type { StockOutDto } from './dto/stock-out.dto.js';
import type {
  LastSupplierDto,
  LocationStockSummaryDto,
  ProductStockDto,
  StockChangeResultDto,
  StockInHistoryDetailDto,
  StockInHistoryEntryDto,
  StockInHistoryProductDto,
  StockInHistoryUserDto,
} from './dto/stock-response.dto.js';
import type {
  ProductStockQueryDto,
  StockInHistoryQueryDto,
  StockQueryDto,
} from './dto/stock-query.dto.js';
import { Purchase } from './entities/purchase.entity.js';
import { PurchaseLine } from './entities/purchase-line.entity.js';
import { StockLevel } from './entities/stock-level.entity.js';
import {
  MovementType,
  StockMovement,
} from './entities/stock-movement.entity.js';
import { stockStatusOf, stockStatusSql } from './stock-status.js';
import { NO_USAGE } from '../products/product-usage.js';
import { OutboxKind } from '../telegram/entities/telegram-outbox.entity.js';
import { TelegramService } from '../telegram/telegram.service.js';

/**
 * Stock enters and leaves the business by hand (stock in, stock out) only at Warehouse A.
 * WH_B and SHOP_C get stock through transfers and lose it through sales and transfer
 * shortages (docs/features/stock.md). Matched on the code, since the name can be edited.
 */
export const STOCK_ENTRY_LOCATION = 'WH_A';

function assertStockEntryLocation(
  location: Location,
  change: 'in' | 'out',
): void {
  if (location.code !== STOCK_ENTRY_LOCATION)
    throw new BadRequestException(
      `Stock ${change} is only allowed at ${STOCK_ENTRY_LOCATION}, not ${location.code}. Other locations get stock through transfers.`,
    );
}

/** The ledger type each kind of stock in writes (see stockIn). */
const STOCK_IN_MOVEMENT: Record<StockInType, MovementType> = {
  [StockInType.PURCHASE]: MovementType.STOCK_IN,
  [StockInType.ADJUSTMENT]: MovementType.ADJUSTMENT,
};

/**
 * The movements of one stock in share all of these: they are saved in one transaction, so
 * created_at (the transaction time) is equal, as are the user, the purchase (ref_id) and an
 * adjustment's reason (note). Grouping by them gives one entry per purchase or adjustment.
 */
const STOCK_IN_GROUP = `m."type", m."location_id", m."created_at", m."user_id", m."ref_id", m."note"`;

/**
 * True unless the stock in was deleted: deleting writes a VOID movement pointing at each of
 * its movements (the ledger is append-only, so the originals stay). `m` is the movement.
 */
const NOT_DELETED_SQL = `NOT EXISTS (
  SELECT 1 FROM "stock_movements" v
  WHERE v."ref_type" = 'stock_movement' AND v."ref_id" = m."id" AND v."type" = 'VOID')`;

/** Recounting stock in a new mini unit isn't a stock in (ProductsService.changeMiniPerUnit). */
const NOT_CONVERSION_SQL = `m."ref_type" IS DISTINCT FROM '${UNIT_CONVERSION_REF}'`;

/** The columns of a grouped stock in (`ids` is added by each query). */
const STOCK_IN_GROUP_COLUMNS = `
  MIN(m."id")::text AS "id", m."type", m."location_id"::text AS "location_id", m."created_at",
  m."user_id"::text AS "user_id", m."ref_id"::text AS "ref_id", m."note",
  COUNT(*)::int AS "line_count",
  SUM(m."qty_change" * m."unit_cost" / COALESCE(m."mini_per_unit", 1))::text AS "total_cost"`;

/** A grouped stock-in row as Postgres returns it. */
interface StockInGroupRow {
  id: string;
  type: MovementType;
  location_id: string;
  created_at: Date;
  user_id: string | null;
  ref_id: string | null;
  note: string | null;
  line_count: number;
  total_cost: string | null;
  /** The list: the first 3 product ids. The detail: every movement id. */
  ids: string[];
}

/** One line of a stock change after validation, with the USD cost to record on the movement. */
interface MovementLine {
  productId: string;
  quantity: string;
  /** Per main unit. */
  unitCostUsd: string | null;
  miniPerUnit: number | null;
}

/** The response body; the class is the Swagger model. */
export type StockChangeResult = StockChangeResultDto;

/** One product's stock at one location, locked for the rest of the transaction. */
export interface AvailableStock {
  onHand: string;
  /** Held for open transfer requests from this location (status REQUESTED). */
  held: string;
  /** onHand − held: what stock out, a new request or a direct send may take. */
  available: string;
}

/** One ledger row for `StockService.move()`. */
export interface StockMove {
  product: Pick<Product, 'id' | 'code' | 'buyPrice' | 'miniPerUnit'>;
  locationId: string;
  /** Signed decimal string: + in, − out. */
  qtyChange: string;
  type: MovementType;
  refType: string;
  refId: string;
  userId: string;
  note?: string | null;
}

/**
 * Held stock per product at one location: SUM(qty_requested) over the lines of REQUESTED
 * transfers from there (docs/features/transfers.md). Computed, never stored.
 * $1 = location id, $2 = product ids.
 */
const HELD_SQL = `
  SELECT l."product_id", SUM(l."qty_requested")::text AS "held"
  FROM "transfer_lines" l
  JOIN "transfers" t ON t."id" = l."transfer_id"
  WHERE t."status" = 'REQUESTED' AND t."from_location_id" = $1 AND l."product_id" = ANY($2::bigint[])
  GROUP BY l."product_id"`;

/**
 * Per active location: products with a stock row and the units on hand (mini units for a product
 * that has one). One grouped query
 * (the LEFT JOIN keeps a location with no rows, at 0), so the stock page doesn't download
 * every balance to count them.
 */
/**
 * Per product: the supplier of its newest purchase at one location ($1) for these products ($2).
 * DISTINCT ON keeps the first row per product in the ORDER BY, i.e. the latest purchase.
 */
const LAST_SUPPLIER_SQL = `
  SELECT DISTINCT ON (pl."product_id")
    pl."product_id", s."id"::text AS "id", s."code", s."name"
  FROM "purchase_lines" pl
  JOIN "purchases" pu ON pu."id" = pl."purchase_id"
  JOIN "suppliers" s ON s."id" = pu."supplier_id"
  WHERE pu."location_id" = $1 AND pl."product_id" = ANY($2::bigint[])
  ORDER BY pl."product_id", pu."created_at" DESC, pu."id" DESC
`;

const SUMMARY_SQL = `
  SELECT l."id"::text AS "locationId",
         COUNT(sl."product_id")::int AS "products",
         COALESCE(SUM(sl."quantity"), 0)::text AS "quantity"
  FROM "locations" l
  LEFT JOIN "stock_levels" sl ON sl."location_id" = l."id"
  WHERE l."is_active"
  GROUP BY l."id"
  ORDER BY l."id"`;

@Injectable()
export class StockService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly locations: LocationsService,
    private readonly products: ProductsService,
    private readonly suppliers: SuppliersService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly telegram: TelegramService,
  ) {}

  /** Per active location (IN_TRANSIT included): products with a stock row and the units on hand. */
  async summary(): Promise<LocationStockSummaryDto[]> {
    const rows = (await this.dataSource.query(SUMMARY_SQL)) as Array<{
      locationId: string;
      products: number;
      quantity: string;
    }>;
    return rows.map((row) => ({
      ...row,
      quantity: toQuantityString(row.quantity),
    }));
  }

  /** Current balance per product per location, sorted by product name then location. */
  async findLevels(query: StockQueryDto): Promise<Paginated<StockLevel>> {
    const qb = this.dataSource
      .getRepository(StockLevel)
      .createQueryBuilder('level')
      .innerJoinAndSelect('level.product', 'product')
      .innerJoinAndSelect('product.unit', 'unit')
      .leftJoinAndSelect('product.miniUnit', 'miniUnit')
      .innerJoinAndSelect('level.location', 'location')
      .orderBy('product.nameKm', 'ASC')
      .addOrderBy('location.id', 'ASC')
      .skip(query.skip)
      .take(query.limit);
    if (query.location_id)
      qb.andWhere('level.locationId = :locationId', {
        locationId: query.location_id,
      });
    if (query.search) {
      // ILIKE on names uses the pg_trgm GIN indexes.
      qb.andWhere(
        '(product.code ILIKE :search OR product.nameKm ILIKE :search OR product.nameEn ILIKE :search)',
        {
          search: `%${query.search.replace(/[\\%_]/g, '\\$&')}%`,
        },
      );
    }
    const [levels, total] = await qb.getManyAndCount();
    const held = await this.heldByLevel(levels);
    for (const level of levels) {
      this.products.withImageUrls(level.product);
      const amount = held.get(`${level.locationId}:${level.productId}`) ?? '0';
      Object.assign(level, {
        held: toQuantityString(amount),
        available: toQuantityString(
          new Decimal(level.quantity).minus(amount).toFixed(),
        ),
      });
    }
    return paginate([levels, total], query);
  }

  /**
   * Products (the GET /products filters and order) with on hand, held, available and stock
   * status at one location. The stock-status filter runs in SQL, so paging stays correct.
   * A product with no stock_levels row there has 0.
   */
  async findProducts(
    query: ProductStockQueryDto,
  ): Promise<Paginated<ProductStockDto>> {
    const manager = this.dataSource.manager;
    const location = await this.locations.getForStockChange(
      manager,
      query.locationId,
    );
    const threshold = await this.settings.getLowStockThreshold(manager);
    // stock_levels has one row per (location, product), so the join keeps one row per product.
    const qb = this.products
      .listQuery(query)
      .leftJoin(
        StockLevel,
        'sl',
        'sl.productId = p.id AND sl.locationId = :locationId',
        { locationId: location.id },
      );
    if (query.stocked !== undefined)
      qb.andWhere(
        query.stocked ? 'sl.productId IS NOT NULL' : 'sl.productId IS NULL',
      );
    if (query.stockStatus)
      qb.andWhere(
        stockStatusSql(
          'COALESCE(sl.quantity, 0)',
          'p.miniPerUnit',
          query.stockStatus,
        ),
        { threshold },
      );
    if (query.supplierId)
      // Same "newest purchase at this location" rule as LAST_SUPPLIER_SQL.
      qb.andWhere(
        `(SELECT pu."supplier_id" FROM "purchase_lines" pl
          JOIN "purchases" pu ON pu."id" = pl."purchase_id"
          WHERE pl."product_id" = p.id AND pu."location_id" = :locationId
          ORDER BY pu."created_at" DESC, pu."id" DESC LIMIT 1) = :supplierId`,
        { supplierId: query.supplierId },
      );
    const [products, total] = await qb
      .offset(query.skip)
      .limit(query.limit)
      .getManyAndCount();

    const ids = products.map((product) => product.id);
    const usage = await this.products.usage(manager, ids);
    const onHand = new Map<string, string>();
    const held = new Map<string, string>();
    const lastSupplier = new Map<string, LastSupplierDto>();
    if (ids.length) {
      const levels = (await manager.query(
        `SELECT "product_id", "quantity" FROM "stock_levels"
         WHERE "location_id" = $1 AND "product_id" = ANY($2::bigint[])`,
        [location.id, ids],
      )) as Array<{ product_id: string; quantity: string }>;
      for (const row of levels) onHand.set(row.product_id, row.quantity);
      const rows = (await manager.query(HELD_SQL, [
        location.id,
        ids,
      ])) as Array<{
        product_id: string;
        held: string;
      }>;
      for (const row of rows) held.set(row.product_id, row.held);
      const suppliers = (await manager.query(LAST_SUPPLIER_SQL, [
        location.id,
        ids,
      ])) as Array<LastSupplierDto & { product_id: string }>;
      for (const { product_id, ...supplier } of suppliers)
        lastSupplier.set(product_id, supplier);
    }

    const items = products.map((product) => {
      const quantity = new Decimal(onHand.get(product.id) ?? '0');
      const reserved = new Decimal(held.get(product.id) ?? '0');
      return Object.assign(this.products.withImageUrls(product), {
        quantity: quantity.toFixed(3),
        held: reserved.toFixed(3),
        available: quantity.minus(reserved).toFixed(3),
        stockStatus: stockStatusOf(
          quantity.toFixed(),
          threshold,
          product.miniPerUnit,
        ),
        usage: usage.get(product.id) ?? { ...NO_USAGE },
        lastSupplier: lastSupplier.get(product.id) ?? null,
      });
    });
    return paginate([items, total], query);
  }

  /**
   * Stock ins, newest first: one entry per purchase or adjustment, with its line count,
   * total cost and first products. Grouped from the append-only ledger (see STOCK_IN_GROUP).
   */
  async findStockInHistory(
    query: StockInHistoryQueryDto,
  ): Promise<Paginated<StockInHistoryEntryDto>> {
    const params: unknown[] = [
      query.type
        ? [STOCK_IN_MOVEMENT[query.type]]
        : Object.values(STOCK_IN_MOVEMENT),
    ];
    const where = [
      `m."type" = ANY($1::movement_type[])`,
      NOT_DELETED_SQL,
      NOT_CONVERSION_SQL,
    ];
    if (query.locationId) {
      params.push(query.locationId);
      where.push(`m."location_id" = $${params.length}`);
    }
    if (query.supplierId) {
      params.push(query.supplierId);
      where.push(
        `m."type" = 'STOCK_IN' AND m."ref_id" IN (SELECT pu."id" FROM "purchases" pu WHERE pu."supplier_id" = $${params.length})`,
      );
    }
    let having = '';
    if (query.search) {
      params.push(`%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
      const n = params.length;
      // An entry matches when any of its products does.
      having = `HAVING bool_or(p."code" ILIKE $${n} OR p."name_km" ILIKE $${n} OR p."name_en" ILIKE $${n})`;
    }
    const grouped = `
      SELECT ${STOCK_IN_GROUP_COLUMNS},
             (array_agg(m."product_id" ORDER BY m."id"))[1:3]::text[] AS "ids"
      FROM "stock_movements" m
      JOIN "products" p ON p."id" = m."product_id"
      WHERE ${where.join(' AND ')}
      GROUP BY ${STOCK_IN_GROUP}
      ${having}`;
    const [count] = (await this.dataSource.query(
      `SELECT COUNT(*)::int AS "total" FROM (${grouped}) g`,
      params,
    )) as Array<{ total: number }>;
    const rows = (await this.dataSource.query(
      `${grouped} ORDER BY m."created_at" DESC, MIN(m."id") DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, query.limit, query.skip],
    )) as StockInGroupRow[];

    const products = await this.historyProducts(rows.flatMap((row) => row.ids));
    const entries = await this.toHistoryEntries(rows);
    const items = entries.map((entry, index) => ({
      ...entry,
      products: rows[index]!.ids.flatMap((id) => {
        const product = products.get(id);
        return product ? [product] : [];
      }),
    }));
    return paginate([items, count?.total ?? 0], query);
  }

  /** One stock in with every product line. 404 unless `id` is a stock-in movement. */
  async findStockInEntry(id: string): Promise<StockInHistoryDetailDto> {
    const row = await this.stockInGroup(this.dataSource.manager, id);

    const movements = await this.dataSource
      .getRepository(StockMovement)
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.product', 'product')
      .innerJoinAndSelect('product.unit', 'unit')
      .leftJoinAndSelect('product.miniUnit', 'miniUnit')
      .where('m.id IN (:...ids)', { ids: row.ids })
      .orderBy('m.id', 'ASC')
      .getMany();
    const lines = movements.map((m) => ({
      id: m.id,
      product: {
        id: m.product.id,
        code: m.product.code,
        nameKm: m.product.nameKm,
        nameEn: m.product.nameEn,
        unit: m.product.unit,
        miniUnit: m.product.miniUnit,
      },
      miniPerUnit: m.miniPerUnit,
      quantity: toQuantityString(m.qtyChange),
      unitCost: m.unitCost ?? '0.00',
      lineTotal: toMoneyString(
        lineTotal(m.unitCost ?? '0', m.qtyChange).dividedBy(
          m.miniPerUnit ?? 1,
        ),
      ),
    }));
    const [entry] = await this.toHistoryEntries([row]);
    return {
      ...entry!,
      products: lines.slice(0, 3).map((line) => ({
        id: line.product.id,
        code: line.product.code,
        nameKm: line.product.nameKm,
        nameEn: line.product.nameEn,
      })),
      lines,
    };
  }

  /**
   * Deletes a stock in: takes its quantities back out with VOID movements (which also hides it
   * from history) and removes its purchase, so the supplier no longer counts it. 409, with
   * nothing changed, if any of the stock has already left or is held. Product costs that a
   * purchase updated stay as they are.
   */
  deleteStockIn(id: string, actorId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      const found = await this.stockInGroup(manager, id);
      const movements = await manager.find(StockMovement, {
        where: { id: In(found.ids) },
        relations: { product: true },
      });
      const stock = await this.lockAvailable(
        manager,
        found.location_id,
        movements.map((m) => m.productId),
      );
      // Read again now that the rows are locked: another request may have just deleted it.
      await this.stockInGroup(manager, id);
      // In today's stock units: the product may have got its mini unit after this stock in.
      const cameIn = (m: StockMovement) =>
        toStockQuantity(m.qtyChange, m.miniPerUnit, m.product);
      for (const m of movements) {
        const { available } = stock.get(m.productId)!;
        if (new Decimal(available).lt(cameIn(m)))
          throw new ConflictException(
            `Some of this stock has already been used: ${m.product.code} has ${available} available, ${toQuantityString(cameIn(m))} came in`,
          );
      }

      for (const m of sortByProduct(movements))
        await this.move(manager, {
          product: {
            id: m.productId,
            code: m.product.code,
            buyPrice: m.unitCost ?? m.product.buyPrice,
            miniPerUnit: m.product.miniPerUnit,
          },
          locationId: found.location_id,
          qtyChange: new Decimal(cameIn(m)).negated().toFixed(),
          type: MovementType.VOID,
          refType: 'stock_movement',
          refId: m.id,
          userId: actorId,
        });

      const [entry] = await this.toHistoryEntries([found]);
      if (entry!.purchaseId) {
        await manager.delete(PurchaseLine, { purchaseId: entry!.purchaseId });
        await manager.delete(Purchase, { id: entry!.purchaseId });
      }
      await this.audit.record(manager, {
        userId: actorId,
        action: 'STOCK_IN_DELETE',
        entity: 'stock_movement',
        entityId: found.id,
        before: {
          type: entry!.type,
          locationId: found.location_id,
          purchaseId: entry!.purchaseId,
          supplierId: entry!.supplier?.id ?? null,
          reason: entry!.reason,
          totalCost: entry!.totalCost,
          lines: movements.map((m) => ({
            productId: m.productId,
            quantity: toQuantityString(m.qtyChange),
            miniPerUnit: m.miniPerUnit,
            unitCost: m.unitCost,
          })),
        },
      });
    });
  }

  /**
   * Every movement of the same stock in as movement `id`, grouped into one row (`ids` holds
   * all of them). 404 unless `id` is a stock-in movement that hasn't been deleted.
   */
  private async stockInGroup(
    manager: EntityManager,
    id: string,
  ): Promise<StockInGroupRow> {
    const [row] = (await manager.query(
      `SELECT ${STOCK_IN_GROUP_COLUMNS},
              array_agg(m."id" ORDER BY m."id")::text[] AS "ids"
       FROM "stock_movements" m
       JOIN "stock_movements" a ON a."id" = $1 AND a."type" = ANY($2::movement_type[])
         AND m."type" = a."type" AND m."location_id" = a."location_id"
         AND m."created_at" = a."created_at"
         AND m."user_id" IS NOT DISTINCT FROM a."user_id"
         AND m."ref_id" IS NOT DISTINCT FROM a."ref_id"
         AND m."note" IS NOT DISTINCT FROM a."note"
       WHERE ${NOT_DELETED_SQL} AND ${NOT_CONVERSION_SQL}
       GROUP BY ${STOCK_IN_GROUP}`,
      [id, Object.values(STOCK_IN_MOVEMENT)],
    )) as StockInGroupRow[];
    if (!row) throw new NotFoundException(`Stock in ${id} not found`);
    return row;
  }

  /** Product id → code and names, for the history preview. */
  private async historyProducts(
    ids: string[],
  ): Promise<Map<string, StockInHistoryProductDto>> {
    if (!ids.length) return new Map();
    const rows = (await this.dataSource.query(
      `SELECT "id"::text AS "id", "code", "name_km" AS "nameKm", "name_en" AS "nameEn"
       FROM "products" WHERE "id" = ANY($1::bigint[])`,
      [[...new Set(ids)]],
    )) as StockInHistoryProductDto[];
    return new Map(rows.map((row) => [row.id, row]));
  }

  /** Grouped rows → entries with supplier and user (one query each for the page). */
  private async toHistoryEntries(
    rows: StockInGroupRow[],
  ): Promise<Array<Omit<StockInHistoryEntryDto, 'products'>>> {
    const purchaseIds = rows.flatMap((row) =>
      row.type === MovementType.STOCK_IN && row.ref_id ? [row.ref_id] : [],
    );
    const userIds = rows.flatMap((row) => (row.user_id ? [row.user_id] : []));
    const suppliers = new Map<string, LastSupplierDto>();
    if (purchaseIds.length) {
      const found = (await this.dataSource.query(
        `SELECT pu."id"::text AS "purchase_id", s."id"::text AS "id", s."code", s."name"
         FROM "purchases" pu JOIN "suppliers" s ON s."id" = pu."supplier_id"
         WHERE pu."id" = ANY($1::bigint[])`,
        [purchaseIds],
      )) as Array<LastSupplierDto & { purchase_id: string }>;
      for (const { purchase_id, ...supplier } of found)
        suppliers.set(purchase_id, supplier);
    }
    const users = new Map<string, StockInHistoryUserDto>();
    if (userIds.length) {
      const found = (await this.dataSource.query(
        `SELECT "id"::text AS "id", "full_name" AS "fullName" FROM "users" WHERE "id" = ANY($1::bigint[])`,
        [[...new Set(userIds)]],
      )) as StockInHistoryUserDto[];
      for (const user of found) users.set(user.id, user);
    }
    return rows.map((row) => {
      const isPurchase = row.type === MovementType.STOCK_IN;
      const purchaseId = isPurchase ? row.ref_id : null;
      return {
        id: row.id,
        createdAt: row.created_at,
        type: isPurchase ? StockInType.PURCHASE : StockInType.ADJUSTMENT,
        locationId: row.location_id,
        purchaseId,
        supplier: purchaseId ? (suppliers.get(purchaseId) ?? null) : null,
        reason: isPurchase ? null : row.note,
        user: row.user_id ? (users.get(row.user_id) ?? null) : null,
        lineCount: row.line_count,
        // Summed unrounded in SQL (numeric), rounded once here.
        totalCost: toMoneyString(row.total_cost ?? '0'),
      };
    });
  }

  /**
   * Locks the location's stock_levels rows for these products (SELECT ... FOR UPDATE, in
   * product-id order, so concurrent changes can't deadlock) and returns on hand, held and
   * available per product. A product without a row has 0 of everything.
   * Two requests for the same last items then run one after the other, and the second sees
   * the first one's hold.
   */
  async lockAvailable(
    manager: EntityManager,
    locationId: string,
    productIds: string[],
  ): Promise<Map<string, AvailableStock>> {
    const ids = sortIds(productIds);
    const rows = (await manager.query(
      `SELECT "product_id", "quantity" FROM "stock_levels"
       WHERE "location_id" = $1 AND "product_id" = ANY($2::bigint[])
       ORDER BY "product_id" FOR UPDATE`,
      [locationId, ids],
    )) as Array<{ product_id: string; quantity: string }>;
    const held = (await manager.query(HELD_SQL, [locationId, ids])) as Array<{
      product_id: string;
      held: string;
    }>;
    const onHand = new Map(rows.map((row) => [row.product_id, row.quantity]));
    const heldBy = new Map(held.map((row) => [row.product_id, row.held]));
    return new Map(
      ids.map((id) => {
        const quantity = new Decimal(onHand.get(id) ?? '0');
        const reserved = new Decimal(heldBy.get(id) ?? '0');
        return [
          id,
          {
            onHand: quantity.toFixed(3),
            held: reserved.toFixed(3),
            available: quantity.minus(reserved).toFixed(3),
          },
        ];
      }),
    );
  }

  /**
   * Writes one stock_movements row and changes the balance in the same transaction.
   * Raising creates the stock_levels row if needed; lowering never goes below 0 (409).
   * Callers check *available* stock first where held stock matters (lockAvailable).
   * Returns the new balance.
   */
  async move(manager: EntityManager, move: StockMove): Promise<string> {
    const quantity = new Decimal(move.qtyChange);
    let balance: string;
    if (quantity.isNegative()) {
      balance = await this.decreaseBalance(
        manager,
        move.locationId,
        move.product,
        quantity.negated().toFixed(),
      );
    } else {
      const [row] = (await manager.query(
        `INSERT INTO "stock_levels" ("location_id", "product_id", "quantity")
         VALUES ($1, $2, $3)
         ON CONFLICT ("location_id", "product_id")
         DO UPDATE SET "quantity" = "stock_levels"."quantity" + EXCLUDED."quantity", "updated_at" = now()
         RETURNING "quantity"`,
        [move.locationId, move.product.id, move.qtyChange],
      )) as Array<{ quantity: string }>;
      balance = row!.quantity;
    }
    await manager.insert(StockMovement, {
      productId: move.product.id,
      locationId: move.locationId,
      qtyChange: move.qtyChange,
      miniPerUnit: move.product.miniPerUnit,
      type: move.type,
      refType: move.refType,
      refId: move.refId,
      unitCost: move.product.buyPrice,
      userId: move.userId,
      note: move.note ?? null,
    });
    await this.checkLowStock(
      manager,
      move.locationId,
      move.product.id,
      balance,
    );
    return balance;
  }

  /** Held amounts for a page of stock levels, keyed `locationId:productId`. */
  private async heldByLevel(
    levels: StockLevel[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const byLocation = new Map<string, string[]>();
    for (const level of levels)
      byLocation.set(level.locationId, [
        ...(byLocation.get(level.locationId) ?? []),
        level.productId,
      ]);
    for (const [locationId, productIds] of byLocation) {
      const rows = (await this.dataSource.query(HELD_SQL, [
        locationId,
        productIds,
      ])) as Array<{ product_id: string; held: string }>;
      for (const row of rows)
        result.set(`${locationId}:${row.product_id}`, row.held);
    }
    return result;
  }

  /** PURCHASE (from a supplier) or ADJUSTMENT (with a reason). Raises the balance. */
  stockIn(dto: StockInDto, actorId: string): Promise<StockChangeResult> {
    const productIds = uniqueProductIds(dto.lines);
    return this.dataSource.transaction(async (manager) => {
      const location = await this.locations.getForStockChange(
        manager,
        dto.locationId,
      );
      assertStockEntryLocation(location, 'in');
      await this.lockAvailable(manager, location.id, productIds);
      const products = await this.products.findForStockChange(
        manager,
        productIds,
        { activeOnly: true },
      );

      if (dto.type === StockInType.PURCHASE) {
        const purchase = await this.createPurchase(
          manager,
          dto,
          products,
          actorId,
        );
        const lines = purchase.lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitCostUsd: line.unitCostUsd,
          miniPerUnit: line.miniPerUnit,
        }));
        const movements = await this.applyIn(
          manager,
          location.id,
          lines,
          actorId,
          {
            type: MovementType.STOCK_IN,
            refType: 'purchase',
            refId: purchase.id,
            note: null,
          },
        );
        const costUpdates =
          dto.updateCost === false
            ? []
            : await this.products.applyPurchaseCosts(
                manager,
                purchase.lines.map((line) => ({
                  productId: line.productId,
                  buyPrice: line.unitCostUsd,
                })),
                actorId,
                purchase.id,
              );
        await this.audit.record(manager, {
          userId: actorId,
          action: 'STOCK_IN',
          entity: 'purchase',
          entityId: purchase.id,
          after: {
            type: dto.type,
            locationId: location.id,
            supplierId: purchase.supplierId,
            currency: purchase.currency,
            rate: purchase.rate,
            total: purchase.total,
            totalUsd: purchase.totalUsd,
            movements,
            costUpdates,
          },
        });
        return {
          locationId: location.id,
          purchaseId: purchase.id,
          movements,
          costUpdates,
        };
      }

      const lines = dto.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        unitCostUsd: line.unitCost ?? products.get(line.productId)!.buyPrice,
        miniPerUnit: products.get(line.productId)!.miniPerUnit,
      }));
      const movements = await this.applyIn(
        manager,
        location.id,
        lines,
        actorId,
        {
          type: MovementType.ADJUSTMENT,
          refType: 'adjustment',
          refId: null,
          note: dto.reason!,
        },
      );
      await this.audit.record(manager, {
        userId: actorId,
        action: 'STOCK_IN',
        entity: 'stock_movement',
        entityId: movements[0]!.id,
        after: {
          type: dto.type,
          locationId: location.id,
          reason: dto.reason,
          movements,
        },
      });
      return {
        locationId: location.id,
        purchaseId: null,
        movements,
        costUpdates: [],
      };
    });
  }

  /** Writes stock off (damaged, lost, other). Rejected if any line would go below 0. */
  stockOut(dto: StockOutDto, actorId: string): Promise<StockChangeResult> {
    const productIds = uniqueProductIds(dto.lines);
    return this.dataSource.transaction(async (manager) => {
      const location = await this.locations.getForStockChange(
        manager,
        dto.locationId,
      );
      assertStockEntryLocation(location, 'out');
      // Stock held for transfer requests can't be written off (docs/features/transfers.md).
      const stock = await this.lockAvailable(manager, location.id, productIds);
      // Inactive products may still be written off.
      const products = await this.products.findForStockChange(
        manager,
        productIds,
        { activeOnly: false },
      );
      for (const line of dto.lines) {
        const { onHand, held, available } = stock.get(line.productId)!;
        if (new Decimal(available).lt(line.quantity))
          throw new ConflictException(
            `Not enough available stock for ${products.get(line.productId)!.code}: ${available} available (${onHand} on hand, ${held} held for transfer requests), ${line.quantity} requested`,
          );
      }

      const movements: StockChangeResult['movements'] = [];
      for (const line of sortByProduct(dto.lines)) {
        const product = products.get(line.productId)!;
        const balance = await this.decreaseBalance(
          manager,
          location.id,
          product,
          line.quantity,
        );
        const movement = await manager.save(
          manager.create(StockMovement, {
            productId: line.productId,
            locationId: location.id,
            qtyChange: new Decimal(line.quantity).negated().toFixed(),
            miniPerUnit: product.miniPerUnit,
            type: MovementType.STOCK_OUT,
            reason: dto.reason,
            unitCost: product.buyPrice,
            userId: actorId,
            note: dto.note ?? null,
          }),
        );
        movements.push({
          id: movement.id,
          productId: line.productId,
          qtyChange: toQuantityString(movement.qtyChange),
          balance,
        });
        await this.checkLowStock(manager, location.id, line.productId, balance);
      }

      await this.audit.record(manager, {
        userId: actorId,
        action: 'STOCK_OUT',
        entity: 'stock_movement',
        entityId: movements[0]!.id,
        after: {
          locationId: location.id,
          reason: dto.reason,
          note: dto.note ?? null,
          movements,
        },
      });
      return {
        locationId: location.id,
        purchaseId: null,
        movements,
        costUpdates: [],
      };
    });
  }

  /**
   * Saves the purchase and its lines. Costs arrive in the purchase currency;
   * USD values use the current USD/KHR rate and are rounded only at the end.
   */
  private async createPurchase(
    manager: EntityManager,
    dto: StockInDto,
    products: Map<string, Product>,
    actorId: string,
  ): Promise<Purchase & { lines: PurchaseLine[] }> {
    const missingCost = dto.lines
      .filter((line) => line.unitCost === undefined)
      .map((line) => line.productId);
    if (missingCost.length) {
      throw new BadRequestException(
        `unitCost is required for a purchase (products: ${missingCost.join(', ')})`,
      );
    }
    const supplier = await this.suppliers.getForPurchase(
      manager,
      dto.supplierId!,
    );
    const rate = await this.settings.getCurrentRate(
      manager,
      CurrencyCode.USD,
      CurrencyCode.KHR,
    );
    const currency = dto.currency ?? CurrencyCode.USD;
    const toUsd = (amount: Decimal) =>
      currency === CurrencyCode.USD ? amount : amount.dividedBy(rate.rate);

    const total = sumMoney(
      dto.lines.map((line) =>
        // The cost is per main unit, the quantity in mini units when the product has one.
        lineTotal(line.unitCost!, line.quantity).dividedBy(
          stockPerUnit(products.get(line.productId)!),
        ),
      ),
    );
    const purchase = await manager.save(
      manager.create(Purchase, {
        locationId: dto.locationId,
        supplierId: supplier.id,
        currency,
        total: toMoneyString(total),
        exchangeRateId: rate.id,
        rate: rate.rate,
        totalUsd: toMoneyString(toUsd(total)),
        createdBy: actorId,
      }),
    );
    const lines = await manager.save(
      dto.lines.map((line) =>
        manager.create(PurchaseLine, {
          purchaseId: purchase.id,
          productId: line.productId,
          quantity: line.quantity,
          miniPerUnit: products.get(line.productId)!.miniPerUnit,
          unitCostUsd: toMoneyString(toUsd(money(line.unitCost!))),
        }),
      ),
    );
    return Object.assign(purchase, { lines });
  }

  /** Inserts one movement per line and raises each balance (creating the row if needed). */
  private async applyIn(
    manager: EntityManager,
    locationId: string,
    lines: MovementLine[],
    actorId: string,
    movement: {
      type: MovementType;
      refType: string;
      refId: string | null;
      note: string | null;
    },
  ): Promise<StockChangeResult['movements']> {
    const result: StockChangeResult['movements'] = [];
    for (const line of sortByProduct(lines)) {
      const saved = await manager.save(
        manager.create(StockMovement, {
          productId: line.productId,
          locationId,
          qtyChange: line.quantity,
          miniPerUnit: line.miniPerUnit,
          type: movement.type,
          refType: movement.refType,
          refId: movement.refId,
          unitCost: line.unitCostUsd,
          userId: actorId,
          note: movement.note,
        }),
      );
      // Atomic upsert: safe when two requests add the same product at once.
      const [row] = (await manager.query(
        `INSERT INTO "stock_levels" ("location_id", "product_id", "quantity")
         VALUES ($1, $2, $3)
         ON CONFLICT ("location_id", "product_id")
         DO UPDATE SET "quantity" = "stock_levels"."quantity" + EXCLUDED."quantity", "updated_at" = now()
         RETURNING "quantity"`,
        [locationId, line.productId, line.quantity],
      )) as Array<{ quantity: string }>;
      result.push({
        id: saved.id,
        productId: line.productId,
        qtyChange: toQuantityString(saved.qtyChange),
        balance: row!.quantity,
      });
      await this.checkLowStock(
        manager,
        locationId,
        line.productId,
        row!.quantity,
      );
    }
    return result;
  }

  /**
   * Lowers the balance only if enough stock is there, in one statement, so two
   * concurrent stock outs can't both pass a check and drive it below 0.
   */
  private async decreaseBalance(
    manager: EntityManager,
    locationId: string,
    product: Pick<Product, 'id' | 'code'>,
    quantity: string,
  ): Promise<string> {
    const [rows] = (await manager.query(
      `UPDATE "stock_levels" SET "quantity" = "quantity" - $3, "updated_at" = now()
       WHERE "location_id" = $1 AND "product_id" = $2 AND "quantity" >= $3
       RETURNING "quantity"`,
      [locationId, product.id, quantity],
    )) as [Array<{ quantity: string }>, number];
    if (rows.length) return rows[0]!.quantity;

    const current = await manager.findOneBy(StockLevel, {
      locationId,
      productId: product.id,
    });
    throw new ConflictException(
      `Not enough stock for ${product.code}: ${current?.quantity ?? '0'} available, ${quantity} requested`,
    );
  }

  /** Re-arm on recovery and enqueue one message when a balance first becomes low. */
  private async checkLowStock(
    manager: EntityManager,
    locationId: string,
    productId: string,
    quantity: string,
  ): Promise<void> {
    const [context] = (await manager.query(
      `SELECT l."code" AS "locationCode", l."name" AS "locationName", p."code" AS "productCode",
              p."name_km" AS "productName", p."mini_per_unit" AS "miniPerUnit",
              u."name_km" AS "unitName", mu."name_km" AS "miniUnitName"
       FROM "locations" l CROSS JOIN "products" p
       JOIN "units" u ON u."id" = p."unit_id"
       LEFT JOIN "units" mu ON mu."id" = p."mini_unit_id"
       WHERE l."id" = $1 AND p."id" = $2`,
      [locationId, productId],
    )) as Array<{
      locationCode: string;
      locationName: string;
      productCode: string;
      productName: string;
      miniPerUnit: number | null;
      unitName: string;
      miniUnitName: string | null;
    }>;
    if (!context || context.locationCode === 'IN_TRANSIT') return;

    const threshold = await this.settings.getLowStockThreshold(manager);
    if (
      stockStatusOf(quantity, threshold, context.miniPerUnit) === 'IN_STOCK'
    ) {
      await manager.query(
        `UPDATE "low_stock_alerts" SET "cleared_at" = now()
         WHERE "location_id" = $1 AND "product_id" = $2 AND "cleared_at" IS NULL`,
        [locationId, productId],
      );
      return;
    }

    const reactivated = (await manager.query(
      `INSERT INTO "low_stock_alerts" ("location_id", "product_id", "alerted_at", "cleared_at")
       VALUES ($1, $2, now(), NULL)
       ON CONFLICT ("location_id", "product_id") DO UPDATE
       SET "alerted_at" = now(), "cleared_at" = NULL
       WHERE "low_stock_alerts"."cleared_at" IS NOT NULL
       RETURNING "location_id"`,
      [locationId, productId],
    )) as Array<{ location_id: string }>;
    if (reactivated.length) {
      await this.telegram.enqueue(manager, OutboxKind.LOW_STOCK, {
        location: context.locationName,
        product: context.productName,
        code: context.productCode,
        quantity,
        ...(context.miniUnitName
          ? {
              quantityText: stockText(
                quantity,
                context.miniPerUnit,
                { nameKm: context.unitName },
                { nameKm: context.miniUnitName },
              ),
            }
          : {}),
        threshold,
        time: new Date().toISOString(),
      });
    }
  }
}

/** Quantities as Postgres returns them, e.g. "10" -> "10.000". */
function toQuantityString(value: string): string {
  return new Decimal(value).toFixed(3);
}

/** Rejects a product listed twice in one request; returns the ids. */
export function uniqueProductIds(
  lines: Array<{ productId: string }>,
): string[] {
  const ids = lines.map((line) => line.productId);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) {
    throw new BadRequestException(
      `Each product may appear once; repeated: ${[...new Set(duplicates)].join(', ')}`,
    );
  }
  return ids;
}

const byBigInt = (a: string, b: string) =>
  BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0;

/** Same lock order in every request, so concurrent changes can't deadlock. */
function sortByProduct<T extends { productId: string }>(lines: T[]): T[] {
  return [...lines].sort((a, b) => byBigInt(a.productId, b.productId));
}

/** Product ids in lock order. */
export function sortIds(ids: string[]): string[] {
  return [...ids].sort(byBigInt);
}

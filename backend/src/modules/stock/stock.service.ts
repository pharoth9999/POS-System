import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Decimal } from 'decimal.js';
import type { DataSource, EntityManager } from 'typeorm';
import { type Paginated, paginate } from '../../common/dto/pagination.dto.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import {
  lineTotal,
  money,
  sumMoney,
  toMoneyString,
} from '../../common/money/money.js';
import { AuditService } from '../audit/audit.service.js';
import { LocationsService } from '../locations/locations.service.js';
import type { Product } from '../products/entities/product.entity.js';
import { ProductsService } from '../products/products.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type StockInDto, StockInType } from './dto/stock-in.dto.js';
import type { StockOutDto } from './dto/stock-out.dto.js';
import type { StockChangeResultDto } from './dto/stock-response.dto.js';
import type { StockQueryDto } from './dto/stock-query.dto.js';
import { Purchase } from './entities/purchase.entity.js';
import { PurchaseLine } from './entities/purchase-line.entity.js';
import { StockLevel } from './entities/stock-level.entity.js';
import {
  MovementType,
  StockMovement,
} from './entities/stock-movement.entity.js';

/** One line of a stock change after validation, with the USD cost to record on the movement. */
interface MovementLine {
  productId: string;
  quantity: string;
  unitCostUsd: string | null;
}

/** The response body; the class is the Swagger model. */
export type StockChangeResult = StockChangeResultDto;

@Injectable()
export class StockService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly locations: LocationsService,
    private readonly products: ProductsService,
    private readonly suppliers: SuppliersService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Current balance per product per location, sorted by product name then location. */
  async findLevels(query: StockQueryDto): Promise<Paginated<StockLevel>> {
    const qb = this.dataSource
      .getRepository(StockLevel)
      .createQueryBuilder('level')
      .innerJoinAndSelect('level.product', 'product')
      .innerJoinAndSelect('product.unit', 'unit')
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
    for (const level of levels) this.products.withImageUrls(level.product);
    return paginate([levels, total], query);
  }

  /** PURCHASE (from a supplier) or ADJUSTMENT (with a reason). Raises the balance. */
  stockIn(dto: StockInDto, actorId: string): Promise<StockChangeResult> {
    const productIds = uniqueProductIds(dto.lines);
    return this.dataSource.transaction(async (manager) => {
      const location = await this.locations.getForStockChange(
        manager,
        dto.locationId,
      );
      const products = await this.products.findForStockChange(
        manager,
        productIds,
        { activeOnly: true },
      );

      if (dto.type === StockInType.PURCHASE) {
        const purchase = await this.createPurchase(manager, dto, actorId);
        const lines = purchase.lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitCostUsd: line.unitCostUsd,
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
          },
        });
        return { locationId: location.id, purchaseId: purchase.id, movements };
      }

      const lines = dto.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        unitCostUsd: line.unitCost ?? products.get(line.productId)!.buyPrice,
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
      return { locationId: location.id, purchaseId: null, movements };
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
      // Inactive products may still be written off.
      const products = await this.products.findForStockChange(
        manager,
        productIds,
        { activeOnly: false },
      );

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
      return { locationId: location.id, purchaseId: null, movements };
    });
  }

  /**
   * Saves the purchase and its lines. Costs arrive in the purchase currency;
   * USD values use the current USD/KHR rate and are rounded only at the end.
   */
  private async createPurchase(
    manager: EntityManager,
    dto: StockInDto,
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
      dto.lines.map((line) => lineTotal(line.unitCost!, line.quantity)),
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
    product: Product,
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
}

/** Quantities as Postgres returns them, e.g. "10" -> "10.000". */
function toQuantityString(value: string): string {
  return new Decimal(value).toFixed(3);
}

/** Rejects a product listed twice in one request; returns the ids. */
function uniqueProductIds(lines: Array<{ productId: string }>): string[] {
  const ids = lines.map((line) => line.productId);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicates.length) {
    throw new BadRequestException(
      `Each product may appear once; repeated: ${[...new Set(duplicates)].join(', ')}`,
    );
  }
  return ids;
}

/** Same lock order in every request, so concurrent changes can't deadlock. */
function sortByProduct<T extends { productId: string }>(lines: T[]): T[] {
  return [...lines].sort((a, b) =>
    BigInt(a.productId) < BigInt(b.productId) ? -1 : 1,
  );
}

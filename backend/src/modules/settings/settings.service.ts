import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  type DataSource,
  type EntityManager,
  LessThanOrEqual,
  QueryFailedError,
} from 'typeorm';
import { Decimal } from 'decimal.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import {
  paginate,
  type PaginationQueryDto,
} from '../../common/dto/pagination.dto.js';
import type { CreateExchangeRateDto } from './dto/exchange-rate.dto.js';
import { Setting } from './entities/setting.entity.js';
import { ExchangeRate } from './entities/exchange-rate.entity.js';
import { OutboxKind } from '../telegram/entities/telegram-outbox.entity.js';
import { TelegramService } from '../telegram/telegram.service.js';
import { stockStatusOf } from '../stock/stock-status.js';

/** Used while `settings.low_stock_threshold` isn't set (or isn't a number >= 0). */
export const DEFAULT_LOW_STOCK_THRESHOLD = '10';

@Injectable()
export class SettingsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly telegram: TelegramService,
  ) {}

  async listRates(query: PaginationQueryDto) {
    return paginate(
      await this.db.manager.findAndCount(ExchangeRate, {
        where: { fromCurrency: CurrencyCode.USD, toCurrency: CurrencyCode.KHR },
        order: { effectiveFrom: 'DESC' },
        take: query.limit,
        skip: query.skip,
      }),
      query,
    );
  }

  /** The rate in force now, with where it came from (NBC or typed by an admin). */
  async currentRate() {
    const rate = await this.getCurrentRate(this.db.manager);
    return {
      rate: rate.rate,
      source: rate.source,
      sourceRate: rate.sourceRate,
      effectiveFrom: rate.effectiveFrom,
    };
  }

  async appendRate(dto: CreateExchangeRateDto, actorId: string) {
    const effectiveFrom = dto.effectiveFrom
      ? new Date(dto.effectiveFrom)
      : new Date();
    if (Number.isNaN(effectiveFrom.getTime()))
      throw new BadRequestException('Invalid effective date');
    try {
      const repo = this.db.getRepository(ExchangeRate);
      const rate = await repo.save(
        repo.create({
          rate: dto.rate,
          createdBy: actorId,
          effectiveFrom,
        }),
      );
      return await repo.findOneByOrFail({ id: rate.id });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        error.driverError.constraint === 'UQ_exchange_rates_pair_effective_from'
      )
        throw new ConflictException(
          'An exchange rate already exists for this effective time',
        );
      throw error;
    }
  }

  async getKhrRoundingStep(manager: EntityManager): Promise<string> {
    const setting = await manager.findOneBy(Setting, {
      key: 'khr_rounding_step',
    });
    if (!setting) return '1';
    if (!/^[1-9]\d{0,13}$/.test(setting.value))
      throw new ConflictException(
        'khr_rounding_step must be a positive whole number of riel',
      );
    return setting.value;
  }

  /** Current rate = newest row with effective_from <= now(). */
  async getCurrentRate(
    manager: EntityManager,
    from: CurrencyCode = CurrencyCode.USD,
    to: CurrencyCode = CurrencyCode.KHR,
  ): Promise<ExchangeRate> {
    const rate = await manager.findOne(ExchangeRate, {
      where: {
        fromCurrency: from,
        toCurrency: to,
        effectiveFrom: LessThanOrEqual(new Date()),
      },
      order: { effectiveFrom: 'DESC' },
    });
    if (!rate)
      throw new ConflictException(`No ${from}/${to} exchange rate is set`);
    return rate;
  }

  /**
   * The one global low-stock threshold (`settings.low_stock_threshold`), as a quantity string.
   * Falls back to DEFAULT_LOW_STOCK_THRESHOLD when the row is missing or not a number >= 0.
   */
  async getLowStockThreshold(manager: EntityManager): Promise<string> {
    const setting = await manager.findOneBy(Setting, {
      key: 'low_stock_threshold',
    });
    try {
      const value = new Decimal(setting?.value.trim() ?? '');
      if (value.isFinite() && !value.isNegative()) return value.toFixed();
    } catch {
      // Not a number: use the default.
    }
    return DEFAULT_LOW_STOCK_THRESHOLD;
  }

  async getLowStockThresholdSetting(): Promise<{ threshold: string }> {
    return {
      threshold: await this.getLowStockThreshold(this.db.manager),
    };
  }

  async setLowStockThreshold(
    threshold: string,
    actorId: string,
  ): Promise<{ threshold: string }> {
    const normalized = new Decimal(threshold).toFixed();
    await this.db.transaction(async (manager) => {
      await manager.getRepository(Setting).upsert(
        { key: 'low_stock_threshold', value: normalized, updatedBy: actorId },
        ['key'],
      );
      await this.syncLowStockAlerts(manager, normalized);
    });
    return { threshold: normalized };
  }

  /** Re-evaluate existing balances when the global threshold changes. */
  private async syncLowStockAlerts(
    manager: EntityManager,
    threshold: string,
  ): Promise<void> {
    const balances = (await manager.query(
      `SELECT sl."location_id" AS "locationId", l."code" AS "locationCode", l."name" AS "locationName",
              sl."product_id" AS "productId", p."code" AS "productCode", p."name_km" AS "productName", sl."quantity"
       FROM "stock_levels" sl
       JOIN "locations" l ON l."id" = sl."location_id"
       JOIN "products" p ON p."id" = sl."product_id"
       WHERE l."code" <> 'IN_TRANSIT'`,
    )) as Array<{
      locationId: string;
      locationCode: string;
      locationName: string;
      productId: string;
      productCode: string;
      productName: string;
      quantity: string;
    }>;

    for (const balance of balances) {
      if (stockStatusOf(balance.quantity, threshold) === 'IN_STOCK') {
        await manager.query(
          `UPDATE "low_stock_alerts" SET "cleared_at" = now()
           WHERE "location_id" = $1 AND "product_id" = $2 AND "cleared_at" IS NULL`,
          [balance.locationId, balance.productId],
        );
        continue;
      }

      const activated = (await manager.query(
        `INSERT INTO "low_stock_alerts" ("location_id", "product_id", "alerted_at", "cleared_at")
         VALUES ($1, $2, now(), NULL)
         ON CONFLICT ("location_id", "product_id") DO UPDATE
         SET "alerted_at" = now(), "cleared_at" = NULL
         WHERE "low_stock_alerts"."cleared_at" IS NOT NULL
         RETURNING "location_id"`,
        [balance.locationId, balance.productId],
      )) as Array<{ location_id: string }>;
      if (activated.length) {
        await this.telegram.enqueue(manager, OutboxKind.LOW_STOCK, {
          location: balance.locationName,
          product: balance.productName,
          code: balance.productCode,
          quantity: balance.quantity,
          threshold,
          time: new Date().toISOString(),
        });
      }
    }
  }
}

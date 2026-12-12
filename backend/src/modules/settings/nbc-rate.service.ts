import {
  BadGatewayException,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { Decimal } from 'decimal.js';
import type { DataSource } from 'typeorm';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { UsersService } from '../users/users.service.js';
import { ExchangeRate, RateSource } from './entities/exchange-rate.entity.js';

/** A USD→KHR rate outside this range is treated as a bad answer, never saved. */
const MIN_RATE = new Decimal(1000);
const MAX_RATE = new Decimal(10000);

export interface NbcRate {
  /** KHR per USD, exactly as NBC published it (at most 4 decimals, the column's scale). */
  rate: string;
  /** NBC's publication day, YYYY-MM-DD. */
  date: string;
}

export interface NbcSyncResult {
  /** saved = a new rate row; unchanged = the current rate is already this NBC rate. */
  status: 'saved' | 'unchanged';
  nbc: NbcRate;
  rate: ExchangeRate;
}

/**
 * Keeps the USD→KHR rate equal to the National Bank of Cambodia's official rate, used exactly
 * (no rounding). Source: Frankfurter's NBC provider (free, no key), `NBC_RATE_URL`.
 * Runs at start-up and at 08:30 and 17:30 Phnom Penh time (NBC publishes on working days),
 * and on demand (POST /exchange-rates/sync-nbc). A new row is appended only when the rate
 * changed, as source NBC with `source_rate` = the published rate. A failed fetch keeps the
 * last rate. Off when NBC_RATE_SYNC=false or under tests.
 */
@Injectable()
export class NbcRateService implements OnApplicationBootstrap {
  private readonly logger = new Logger(NbcRateService.name);
  private readonly enabled: boolean;
  private readonly url: string;
  private running: Promise<NbcSyncResult> | null = null;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly users: UsersService,
    config: ConfigService,
  ) {
    this.url = config.get<string>('nbcRate.url') ?? '';
    this.enabled =
      config.get<boolean>('nbcRate.enabled') !== false &&
      config.get<string>('nodeEnv') !== 'test' &&
      Boolean(this.url);
  }

  onApplicationBootstrap(): void {
    // Don't hold up start-up: fetch in the background.
    void this.scheduled();
  }

  @Cron('0 30 8,17 * * *', { name: 'nbc-rate', timeZone: 'Asia/Phnom_Penh' })
  async scheduled(): Promise<void> {
    if (!this.enabled) return;
    try {
      const result = await this.sync();
      if (result.status === 'saved')
        this.logger.log(
          `USD→KHR set to NBC ${result.nbc.rate} (${result.nbc.date})`,
        );
    } catch (error) {
      this.logger.warn(
        `NBC rate update failed, keeping the current rate: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Fetches NBC's latest rate and saves it when NBC published a new figure (it differs from the last
   * NBC rate saved). A rate the admin set by hand stays until NBC publishes something new. One at a time.
   */
  sync(actorId?: string): Promise<NbcSyncResult> {
    this.running ??= this.syncOnce(actorId).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async syncOnce(actorId?: string): Promise<NbcSyncResult> {
    const nbc = await this.fetchLatest();
    return this.db.transaction(async (manager) => {
      const pair = {
        fromCurrency: CurrencyCode.USD,
        toCurrency: CurrencyCode.KHR,
      };
      const order = { effectiveFrom: 'DESC', id: 'DESC' } as const;
      const current = await manager.findOne(ExchangeRate, { where: pair, order });
      const lastNbc = await manager.findOne(ExchangeRate, {
        where: { ...pair, source: RateSource.NBC },
        order,
      });
      const known = lastNbc?.sourceRate ?? lastNbc?.rate;
      if (
        current &&
        (new Decimal(current.rate).eq(nbc.rate) ||
          (known !== undefined && new Decimal(known).eq(nbc.rate)))
      )
        return { status: 'unchanged' as const, nbc, rate: current };
      const saved = await manager.save(
        manager.create(ExchangeRate, {
          ...pair,
          rate: nbc.rate,
          source: RateSource.NBC,
          sourceRate: nbc.rate,
          effectiveFrom: new Date(),
          createdBy: actorId ?? (await this.users.systemActorId()),
        }),
      );
      return {
        status: 'saved' as const,
        nbc,
        rate: await manager.findOneByOrFail(ExchangeRate, { id: saved.id }),
      };
    });
  }

  /** NBC's latest USD→KHR rate. 502 when the source is down or answers something unexpected. */
  async fetchLatest(): Promise<NbcRate> {
    let body: unknown;
    try {
      const response = await fetch(this.url, {
        signal: AbortSignal.timeout(10_000),
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      body = await response.json();
    } catch (error) {
      throw new BadGatewayException(
        `Could not get the NBC exchange rate: ${(error as Error).message}`,
      );
    }
    return parseNbcRate(body);
  }
}

/** Reads `[{ date, base: 'USD', quote: 'KHR', rate }]` (Frankfurter v2); the newest date wins. */
export function parseNbcRate(body: unknown): NbcRate {
  const rows = Array.isArray(body)
    ? (body as Array<Record<string, unknown>>)
    : [];
  const usdKhr = rows
    .filter(
      (row) =>
        row?.base === 'USD' &&
        row?.quote === 'KHR' &&
        typeof row.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
        (typeof row.rate === 'number' || typeof row.rate === 'string'),
    )
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latest = usdKhr[0];
  if (!latest)
    throw new BadGatewayException('The NBC answer has no USD→KHR rate');
  let rate: Decimal;
  try {
    rate = new Decimal(String(latest.rate));
  } catch {
    throw new BadGatewayException('The NBC USD→KHR rate is not a number');
  }
  if (!rate.isFinite() || rate.lt(MIN_RATE) || rate.gt(MAX_RATE))
    throw new BadGatewayException(
      `The NBC USD→KHR rate ${rate.toString()} is outside ${MIN_RATE.toString()}–${MAX_RATE.toString()}`,
    );
  return {
    rate: rate.toDecimalPlaces(4).toFixed(4),
    date: String(latest.date),
  };
}

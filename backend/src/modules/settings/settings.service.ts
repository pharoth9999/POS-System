import { ConflictException, Injectable } from '@nestjs/common';
import { type EntityManager, LessThanOrEqual } from 'typeorm';
import { Decimal } from 'decimal.js';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { ExchangeRate } from './entities/exchange-rate.entity.js';
import { Setting } from './entities/setting.entity.js';

/** Used while `settings.low_stock_threshold` isn't set (or isn't a number >= 0). */
export const DEFAULT_LOW_STOCK_THRESHOLD = '10';

@Injectable()
export class SettingsService {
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
}

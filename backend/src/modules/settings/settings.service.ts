import { ConflictException, Injectable } from '@nestjs/common';
import { type EntityManager, LessThanOrEqual } from 'typeorm';
import { CurrencyCode } from '../../common/enums/currency-code.enum.js';
import { ExchangeRate } from './entities/exchange-rate.entity.js';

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
}

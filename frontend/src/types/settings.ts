import type { QuantityString } from './api'

/** backend: modules/settings/dto/low-stock-threshold.dto.ts */
export interface LowStockThreshold {
  threshold: QuantityString
}

/** backend: modules/settings/entities/exchange-rate.entity.ts RateSource */
export type RateSource = 'MANUAL' | 'NBC'

/** backend: modules/settings/dto/exchange-rate.dto.ts CurrentRateDto (GET /exchange-rates/current) */
export interface CurrentExchangeRate {
  /** KHR per USD, e.g. "4073.0000". */
  rate: string
  source: RateSource
  sourceRate: string | null
  effectiveFrom: string
}

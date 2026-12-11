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

/** backend: modules/settings/dto/exchange-rate.dto.ts NbcSyncResponseDto (POST /exchange-rates/sync-nbc) */
export interface NbcSyncResult {
  status: 'saved' | 'unchanged'
  /** NBC's publication day, YYYY-MM-DD. */
  nbcDate: string
  current: CurrentExchangeRate
}

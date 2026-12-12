import type { CurrentExchangeRate, NbcSyncResult } from '@/types'

import { api } from './api'

/** backend: modules/settings/exchange-rates.controller.ts */
export const exchangeRateService = {
  /** The USD→KHR rate sales use now, and where it came from (NBC or typed by an admin). */
  async current(): Promise<CurrentExchangeRate> {
    const { data } = await api.get<CurrentExchangeRate>('/exchange-rates/current')
    return data
  },

  /** Admin: set the rate by hand (source MANUAL). It stays until NBC publishes a new figure. */
  async set(rate: string): Promise<CurrentExchangeRate> {
    const { data } = await api.post<CurrentExchangeRate>('/exchange-rates', { rate })
    return { rate: data.rate, source: data.source, sourceRate: data.sourceRate, effectiveFrom: data.effectiveFrom }
  },

  /** Admin: fetch the National Bank of Cambodia rate now and use it exactly (502 if NBC can't be reached). */
  async syncNbc(): Promise<NbcSyncResult> {
    const { data } = await api.post<NbcSyncResult>('/exchange-rates/sync-nbc')
    return data
  },
}

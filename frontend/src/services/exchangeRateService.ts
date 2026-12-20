import type { CurrentExchangeRate } from '@/types'

import { api } from './api'

/** backend: modules/settings/exchange-rates.controller.ts */
export const exchangeRateService = {
  /** The USD-to-KHR rate currently used by sales. */
  async current(): Promise<CurrentExchangeRate> {
    const { data } = await api.get<CurrentExchangeRate>('/exchange-rates/current')
    return data
  },

  /** Save a new manual rate. */
  async set(rate: string): Promise<CurrentExchangeRate> {
    const { data } = await api.post<CurrentExchangeRate>('/exchange-rates', { rate })
    return { rate: data.rate, source: data.source, sourceRate: data.sourceRate, effectiveFrom: data.effectiveFrom }
  },
}

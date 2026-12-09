import { api } from './api'

export const exchangeRateService = {
  async current(): Promise<{ rate: string }> {
    const { data } = await api.get<{ rate: string }>('/exchange-rates/current')
    return data
  },
}

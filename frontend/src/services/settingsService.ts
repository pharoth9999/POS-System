import type { LowStockThreshold } from '@/types'

import { api } from './api'

/** backend: modules/settings/settings.controller.ts */
export const settingsService = {
  async lowStockThreshold(): Promise<LowStockThreshold> {
    const { data } = await api.get<LowStockThreshold>('/settings/low-stock-threshold')
    return data
  },

  async updateLowStockThreshold(threshold: string): Promise<LowStockThreshold> {
    const { data } = await api.patch<LowStockThreshold>('/settings/low-stock-threshold', { threshold })
    return data
  },
}

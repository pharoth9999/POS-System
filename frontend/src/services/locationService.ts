import type { Location } from '@/types'

import { api } from './api'

/** backend: modules/locations/locations.controller.ts (any logged-in user) */
export const locationService = {
  async list(): Promise<Location[]> {
    const { data } = await api.get<Location[]>('/locations')
    return data
  },
}

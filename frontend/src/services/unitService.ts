import type {
  CreateUnitRequest,
  Paginated,
  CatalogQuery,
  SetActiveRequest,
  Unit,
  UnitListItem,
  UpdateUnitRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/units/units.controller.ts */
export const unitService = {
  async list(query: CatalogQuery = {}): Promise<Paginated<UnitListItem>> {
    const { data } = await api.get<Paginated<UnitListItem>>('/units', { params: query })
    return data
  },
  async create(body: CreateUnitRequest): Promise<Unit> {
    const { data } = await api.post<Unit>('/units', body)
    return data
  },
  async update(id: string, body: UpdateUnitRequest): Promise<Unit> {
    const { data } = await api.patch<Unit>(`/units/${id}`, body)
    return data
  },
  async setActive(id: string, body: SetActiveRequest): Promise<Unit> {
    const { data } = await api.patch<Unit>(`/units/${id}/active`, body)
    return data
  },
  /** Unused entries only: 409 when a product uses it (deactivate it instead). */
  async remove(id: string): Promise<void> {
    await api.delete(`/units/${id}`)
  },
}

import type {
  CreateUnitRequest,
  Paginated,
  PaginationQuery,
  SetActiveRequest,
  Unit,
  UpdateUnitRequest,
} from '@/types'

import { api } from './api'

/** backend: modules/units/units.controller.ts */
export const unitService = {
  async list(query: PaginationQuery = {}): Promise<Paginated<Unit>> {
    const { data } = await api.get<Paginated<Unit>>('/units', { params: query })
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
}

import type {
  AuditEntry,
  CreateUserRequest,
  Paginated,
  PaginationQuery,
  ResetUserPasswordRequest,
  SetUserActiveRequest,
  UpdateUserRequest,
  User,
  UserActivityQuery,
} from '@/types'

import { api } from './api'

/** backend: modules/users/users.controller.ts (ADMIN only) */
export const userService = {
  async list(query: PaginationQuery = {}): Promise<Paginated<User>> {
    const { data } = await api.get<Paginated<User>>('/users', { params: query })
    return data
  },

  async get(id: string): Promise<User> {
    const { data } = await api.get<User>(`/users/${id}`)
    return data
  },

  async create(body: CreateUserRequest): Promise<User> {
    const { data } = await api.post<User>('/users', body)
    return data
  },

  async update(id: string, body: UpdateUserRequest): Promise<User> {
    const { data } = await api.patch<User>(`/users/${id}`, body)
    return data
  },

  async setActive(id: string, body: SetUserActiveRequest): Promise<User> {
    const { data } = await api.patch<User>(`/users/${id}/active`, body)
    return data
  },

  async resetPassword(id: string, body: ResetUserPasswordRequest): Promise<void> {
    await api.post(`/users/${id}/reset-password`, body)
  },

  /** Audit entries newest first: `direction: 'by'` what the user did, `'on'` what was done to the account. */
  async activity(id: string, query: UserActivityQuery = {}): Promise<Paginated<AuditEntry>> {
    const { data } = await api.get<Paginated<AuditEntry>>(`/users/${id}/activity`, { params: query })
    return data
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/users/${id}`)
  },
}

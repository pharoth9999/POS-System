import type { ActivityQuery, AuditEntry, Paginated } from '@/types'

import { api } from './api'

/** backend: modules/audit/activity.controller.ts (ADMIN only) */
export const activityService = {
  /** What everyone did, newest first. */
  async list(query: ActivityQuery = {}): Promise<Paginated<AuditEntry>> {
    const { data } = await api.get<Paginated<AuditEntry>>('/activity', { params: query })
    return data
  },
}

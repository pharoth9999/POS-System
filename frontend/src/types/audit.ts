import type { IsoDateString, PaginationQuery } from './api'

/** backend: modules/audit/audit-areas.ts (the keys of AUDIT_AREAS) */
export const AUDIT_AREAS = [
  'products',
  'stock',
  'sales',
  'transfers',
  'members',
  'suppliers',
  'users',
  'signIn',
] as const
export type AuditArea = (typeof AUDIT_AREAS)[number]

/** by = what the user did; on = what was done to the user's account. */
export type ActivityDirection = 'by' | 'on'

/** backend: modules/audit/dto/user-activity.dto.ts UserActivityQueryDto */
export interface UserActivityQuery extends PaginationQuery {
  direction?: ActivityDirection
  area?: AuditArea
  from?: IsoDateString
}

/** backend: modules/audit/dto/user-activity.dto.ts AuditActorDto */
export interface AuditActor {
  id: string
  username: string
  fullName: string
}

/** backend: modules/audit/dto/user-activity.dto.ts AuditTargetDto (looked up now, not at the time) */
export interface AuditTarget {
  code: string | null
  name: string | null
  nameEn: string | null
}

/** backend: modules/audit/dto/user-activity.dto.ts AuditEntryDto */
export interface AuditEntry {
  id: string
  createdAt: IsoDateString
  action: string
  entity: string
  entityId: string | null
  actor: AuditActor | null
  target: AuditTarget | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
}

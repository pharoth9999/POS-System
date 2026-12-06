import type { BaseEntity, IsoDateString } from './api'

/** backend: common/enums/role.enum.ts */
export const Role = {
  ADMIN: 'ADMIN',
  CASHIER: 'CASHIER',
} as const
export type Role = (typeof Role)[keyof typeof Role]

/** backend: modules/auth/auth.service.ts */
export interface AuthUser {
  id: string
  username: string
  full_name: string
  role: Role
}

/** backend: modules/users/entities/user.entity.ts (passwordHash is never sent) */
export interface User extends BaseEntity {
  username: string
  fullName: string
  role: Role
  isActive: boolean
  deactivatedAt: IsoDateString | null
  lastLoginAt: IsoDateString | null
}

/** backend: modules/users/dto/create-user.dto.ts */
export interface CreateUserRequest {
  username: string
  fullName: string
  password: string
  role?: Role
}

/** backend: modules/users/dto/update-user.dto.ts (fields may be left out, never null) */
export interface UpdateUserRequest {
  fullName?: string
  role?: Role
}

/** backend: modules/users/dto/set-user-active.dto.ts */
export interface SetUserActiveRequest {
  isActive: boolean
}

/** backend: modules/users/dto/reset-user-password.dto.ts */
export interface ResetUserPasswordRequest {
  newPassword: string
}

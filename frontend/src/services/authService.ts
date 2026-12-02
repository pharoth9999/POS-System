import { api } from './api'
import type { AuthUser } from '@/types'

export interface LoginRequest {
  username: string
  password: string
}

export interface ChangePasswordRequest {
  oldPassword: string
  newPassword: string
}

/** The browser keeps the session only in the server-set HttpOnly cookie. */
export const authService = {
  async login(body: LoginRequest): Promise<AuthUser> {
    const { data } = await api.post<AuthUser>('/auth/login', body)
    return data
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout')
  },

  async me(): Promise<AuthUser> {
    const { data } = await api.get<AuthUser>('/auth/me')
    return data
  },

  async changePassword(body: ChangePasswordRequest): Promise<void> {
    await api.patch('/auth/password', body)
  },
}

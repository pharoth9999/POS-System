import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authService, type ChangePasswordRequest, type LoginRequest } from '@/services/authService'
import { useAuthStore } from '@/stores/authStore'
import type { AuthUser } from '@/types'

vi.mock('@/services/authService', () => ({
  authService: {
    login: vi.fn<(body: LoginRequest) => Promise<AuthUser>>(),
    logout: vi.fn<() => Promise<void>>(),
    me: vi.fn<() => Promise<AuthUser>>(),
    changePassword: vi.fn<(body: ChangePasswordRequest) => Promise<void>>(),
  },
}))

const admin: AuthUser = {
  id: '1',
  username: 'admin',
  full_name: 'Admin User',
  role: 'ADMIN',
}

describe('authStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('restores the user from /auth/me after app startup', async () => {
    vi.mocked(authService.me).mockResolvedValue(admin)
    const auth = useAuthStore()

    await auth.restoreSession()

    expect(authService.me).toHaveBeenCalledOnce()
    expect(auth.user).toEqual(admin)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.isAdmin).toBe(true)
    expect(auth.initialized).toBe(true)
  })

  it('keeps the session empty when /auth/me rejects', async () => {
    vi.mocked(authService.me).mockRejectedValue(new Error('Unauthorized'))
    const auth = useAuthStore()

    await auth.restoreSession()

    expect(auth.user).toBeNull()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.initialized).toBe(true)
  })
})

import type { RouteLocationNormalized } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'

import { authGuard } from '@/router/guard'
import type { useAuthStore } from '@/stores/authStore'

type AuthStore = ReturnType<typeof useAuthStore>

const route = (overrides: Partial<RouteLocationNormalized> = {}) =>
  ({
    name: 'dashboard',
    fullPath: '/dashboard',
    meta: {},
    ...overrides,
  }) as RouteLocationNormalized

const store = (overrides: Partial<AuthStore> = {}) =>
  ({
    restoreSession: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    isAuthenticated: false,
    isAdmin: false,
    user: null,
    ...overrides,
  }) as AuthStore

describe('authGuard', () => {
  it('redirects unauthenticated users to login with their destination', async () => {
    const auth = store()
    await expect(authGuard(route(), auth)).resolves.toEqual({
      name: 'login',
      query: { redirect: '/dashboard' },
    })
  })

  it('sends a cashier away from admin routes to POS', async () => {
    const auth = store({
      isAuthenticated: true,
      user: { id: '2', username: 'cashier', full_name: 'Cashier', role: 'CASHIER' },
    })
    await expect(authGuard(route({ meta: { roles: ['ADMIN'] } }), auth)).resolves.toEqual({
      name: 'pos',
    })
  })

  it('restores the session before deciding access', async () => {
    const auth = store({ isAuthenticated: true, isAdmin: true })
    await expect(authGuard(route(), auth)).resolves.toBe(true)
    expect(auth.restoreSession).toHaveBeenCalledOnce()
  })
})

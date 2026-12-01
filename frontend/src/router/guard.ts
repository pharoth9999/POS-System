import type { RouteLocationNormalized, RouteLocationRaw } from 'vue-router'

import type { useAuthStore } from '@/stores/authStore'

import './meta'

type AuthStore = ReturnType<typeof useAuthStore>

export async function authGuard(
  to: RouteLocationNormalized,
  auth: AuthStore,
): Promise<true | RouteLocationRaw> {
  await auth.restoreSession()

  if (to.meta.public) {
    if (to.name === 'login' && auth.isAuthenticated) return homeFor(auth)
    return true
  }

  if (!auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  const allowedRoles = to.meta.roles
  if (allowedRoles?.length && !allowedRoles.includes(auth.user!.role)) return homeFor(auth)

  return true
}

function homeFor(auth: AuthStore): RouteLocationRaw {
  return { name: auth.isAdmin ? 'dashboard' : 'pos' }
}

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { authService, type ChangePasswordRequest, type LoginRequest } from '@/services/authService'
import type { AuthUser } from '@/types'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null)
  const initialized = ref(false)
  const isAuthenticated = computed(() => user.value !== null)
  const isAdmin = computed(() => user.value?.role === 'ADMIN')
  let restoreRequest: Promise<void> | null = null

  function clearAuth() {
    user.value = null
    initialized.value = true
  }

  async function restoreSession(): Promise<void> {
    if (initialized.value) return
    if (restoreRequest) return restoreRequest

    restoreRequest = authService
      .me()
      .then((currentUser) => {
        user.value = currentUser
      })
      .catch(() => {
        user.value = null
      })
      .finally(() => {
        initialized.value = true
        restoreRequest = null
      })

    return restoreRequest
  }

  async function login(credentials: LoginRequest): Promise<AuthUser> {
    const authenticatedUser = await authService.login(credentials)
    user.value = authenticatedUser
    initialized.value = true
    return authenticatedUser
  }

  async function logout(): Promise<void> {
    try {
      await authService.logout()
    } finally {
      clearAuth()
    }
  }

  async function changePassword(passwords: ChangePasswordRequest): Promise<void> {
    await authService.changePassword(passwords)
  }

  return {
    user,
    initialized,
    isAuthenticated,
    isAdmin,
    clearAuth,
    restoreSession,
    login,
    logout,
    changePassword,
  }
})

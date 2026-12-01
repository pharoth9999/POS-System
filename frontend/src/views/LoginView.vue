<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseInput from '@/components/base/BaseInput.vue'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import eyeIcon from '@/assets/icon/eye-solid.png'
import eyeSlashIcon from '@/assets/icon/eye-slash-solid.png'
import loginImage from '@/assets/images/login_image.png'
import { toApiError } from '@/services/api'
import { useAuthStore } from '@/stores/authStore'

const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const username = ref('')
const password = ref('')
const loading = ref(false)
const showPassword = ref(false)
const errorMessage = ref('')
const usernameError = ref('')
const passwordError = ref('')
const currentYear = new Date().getFullYear()

const inputType = computed(() => (showPassword.value ? 'text' : 'password'))

async function submit() {
  errorMessage.value = ''
  usernameError.value = username.value.trim() ? '' : t('validation.required')
  passwordError.value = password.value ? '' : t('validation.required')
  if (usernameError.value || passwordError.value) return

  loading.value = true
  try {
    const user = await auth.login({ username: username.value.trim(), password: password.value })
    const destination = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const safeRedirect = destination.startsWith('/') && !destination.startsWith('//')
    await router.replace(safeRedirect ? destination : user.role === 'ADMIN' ? '/dashboard' : '/pos')
  } catch (error: unknown) {
    const apiError = toApiError(error)
    if (apiError.status === 401) errorMessage.value = t('auth.invalidCredentials')
    else if (apiError.status === 429) errorMessage.value = t('auth.tooManyAttempts')
    else errorMessage.value = t(apiError.isNetworkError ? 'errors.network' : 'errors.unexpected')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-slate-100">
    <header class="flex min-h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
      <RouterLink to="/login" class="flex flex-col leading-tight" :aria-label="t('app.name')">
        <span class="text-lg font-bold tracking-tight text-slate-900">{{ t('app.name') }}</span>
        <span class="text-xs text-slate-500">{{ t('auth.brandSubtitle') }}</span>
      </RouterLink>
      <LanguageSwitcher />
    </header>

    <main class="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 sm:py-12">
      <section
        class="grid w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-[0_24px_70px_-36px_rgba(15,23,42,0.35)] md:min-h-[430px] md:grid-cols-2"
        :aria-label="t('auth.loginTitle')"
      >
        <aside class="relative hidden min-h-[430px] flex-col justify-end overflow-hidden p-8 text-white md:flex lg:p-10">
          <img :src="loginImage" alt="" aria-hidden="true" class="absolute inset-0 size-full object-cover" />
          <div
            class="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/30 to-slate-900/5"
            aria-hidden="true"
          />
          <div class="relative z-10 max-w-md">
            <div class="mb-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm backdrop-blur-sm">
            </div>
            <h1 class="text-3xl font-bold leading-snug lg:text-4xl">{{ t('auth.welcomeTitle') }}</h1>
            <p class="mt-3 max-w-sm text-sm leading-relaxed text-white/75">{{ t('auth.welcomeBody') }}</p>
          </div>
        </aside>

        <div class="flex items-center px-6 py-8 sm:px-10 lg:px-12">
          <form class="mx-auto w-full max-w-md space-y-5" @submit.prevent="submit">
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">{{ t('app.name') }}</p>
              <h2 class="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {{ t('auth.loginTitle') }}
              </h2>
              <p class="mt-1 text-sm text-slate-500">{{ t('auth.loginSubtitle') }}</p>
            </div>

            <div
              v-if="errorMessage"
              role="alert"
              class="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
            >
              {{ errorMessage }}
            </div>

            <BaseInput
              v-model="username"
              :label="t('auth.username')"
              :error="usernameError"
              required
              autocomplete="username"
              name="username"
              autofocus
              @update:model-value="usernameError = ''"
            />

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label for="login-password" class="text-sm font-medium text-slate-700">
                  {{ t('auth.password') }}
                </label>
              </div>
              <div class="relative">
                <input
                  id="login-password"
                  v-model="password"
                  :type="inputType"
                  name="password"
                  autocomplete="current-password"
                  required
                  class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 pr-12 text-base text-slate-900 shadow-xs outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                  :aria-invalid="passwordError ? true : undefined"
                  @input="passwordError = ''"
                />
                <button
                  type="button"
                  class="absolute inset-y-0 right-0 grid min-h-11 w-11 place-items-center rounded-r-lg text-slate-500 hover:text-slate-800"
                  :aria-label="t(showPassword ? 'auth.hidePassword' : 'auth.showPassword')"
                  :aria-pressed="showPassword"
                  @click="showPassword = !showPassword"
                >
                  <img
                    :src="showPassword ? eyeSlashIcon : eyeIcon"
                    alt=""
                    aria-hidden="true"
                    class="size-4 object-contain"
                  />
                </button>
              </div>
              <p v-if="passwordError" class="text-sm text-red-600">{{ passwordError }}</p>
            </div>

            <BaseButton type="submit" size="lg" block :loading="loading">
              {{ t(loading ? 'auth.signingIn' : 'auth.signIn') }}
              <span aria-hidden="true">→</span>
            </BaseButton>
          </form>
        </div>
      </section>
    </main>

    <footer class="flex flex-col gap-1 border-t border-slate-200 bg-white px-5 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
      <span>{{ t('auth.copyright', { year: currentYear }) }}</span>
      <span>{{ t('auth.footer') }}</span>
    </footer>
  </div>
</template>

<style scoped>
</style>

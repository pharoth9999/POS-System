<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'
import { useAuthStore } from '@/stores/authStore'

/** Full-screen cashier shell matching the Figma's dark left navigation rail. */
const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()
const LINKS = [
  { name: 'pos', label: 'nav.pos' },
  { name: 'posTransfers', label: 'nav.transfers' },
  { name: 'posMembers', label: 'nav.members' },
] as const
</script>

<template>
  <div class="flex h-dvh overflow-hidden bg-slate-100">
    <aside class="flex w-40 shrink-0 flex-col bg-slate-900 px-2 py-4 text-white">
      <p class="mb-7 px-2 text-sm font-bold tracking-wide">{{ t('app.name') }}</p>
      <nav class="flex flex-col gap-1" :aria-label="t('nav.menu')">
        <RouterLink
          v-for="link in LINKS"
          :key="link.name"
          :to="{ name: link.name }"
          class="flex min-h-10 items-center rounded-lg px-3 text-sm text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          exact-active-class="!bg-brand-600 !font-semibold !text-white"
        >
          {{ t(link.label) }}
        </RouterLink>
      </nav>
      <div class="mt-auto border-t border-slate-700 px-2 pt-4">
        <RouterLink
          v-if="auth.isAdmin"
          :to="{ name: 'dashboard' }"
          class="mb-2 flex min-h-10 items-center rounded-lg px-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          {{ t('nav.backOffice') }}
        </RouterLink>
        <p class="px-2 py-1 text-xs text-slate-400">{{ t('pos.shopCashier') }}</p>
      </div>
    </aside>
    <main class="flex min-h-0 min-w-0 flex-1 flex-col">
      <header class="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5">
        <span class="text-xs font-medium tracking-wide text-slate-500">{{ t('pos.shopLocation') }}</span>
        <div class="flex items-center gap-3">
          <LanguageSwitcher />
          <UserMenu v-if="auth.isAdmin" class="[&>button]:!min-h-9 [&>button]:!px-2 [&>button]:!text-slate-600" />
        </div>
      </header>
      <div class="min-h-0 flex-1" :class="route.meta.padded && 'overflow-y-auto p-4 sm:p-6'">
        <RouterView />
      </div>
    </main>
  </div>
</template>

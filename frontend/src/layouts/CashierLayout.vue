<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'
import { useAuthStore } from '@/stores/authStore'

/**
 * Full-screen sale screen: a slim top bar and the POS taking the rest of the
 * viewport. The page doesn't scroll. Views inside manage their own scrolling
 * areas (product grid, cart).
 */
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
  <div class="flex h-dvh flex-col overflow-hidden bg-slate-100">
    <header class="flex items-center gap-3 bg-slate-900 px-4 py-2 text-white">
      <p class="font-semibold">{{ t('app.name') }}</p>
      <nav class="flex gap-1" :aria-label="t('nav.menu')">
        <RouterLink
          v-for="link in LINKS"
          :key="link.name"
          :to="{ name: link.name }"
          class="flex min-h-9 items-center rounded-lg px-3 text-sm text-slate-200 hover:bg-slate-800"
          exact-active-class="!bg-brand-600 !text-white"
        >
          {{ t(link.label) }}
        </RouterLink>
      </nav>
      <div class="flex-1" />
      <RouterLink
        v-if="auth.isAdmin"
        :to="{ name: 'dashboard' }"
        class="flex min-h-9 items-center rounded-lg px-3 text-sm text-slate-200 hover:bg-slate-800"
      >
        {{ t('nav.backOffice') }}
      </RouterLink>
      <LanguageSwitcher />
      <UserMenu />
    </header>
    <main class="min-h-0 flex-1" :class="route.meta.padded && 'overflow-y-auto p-4 sm:p-6'">
      <RouterView />
    </main>
  </div>
</template>

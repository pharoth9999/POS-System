<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

const { t } = useI18n()
const route = useRoute()

const NAV = [
  'dashboard',
  'categories',
  'units',
  'stock',
  'transfers',
  'members',
  'debts',
  'users',
  'settings',
] as const

const NAV_ICONS: Record<(typeof NAV)[number], IconName> = {
  dashboard: 'dashboard',
  categories: 'stock',
  units: 'stock',
  stock: 'stock',
  transfers: 'transfer',
  members: 'member',
  debts: 'debt',
  users: 'user',
  settings: 'setting',
}

// This layout is protected by the ADMIN route metadata.
const navItems = computed(() => NAV.map((name) => ({
  name,
  label: t(`nav.${name}`),
  icon: NAV_ICONS[name],
})))
/** The sidebar item for this page: its own name, or meta.nav (e.g. transferNew → transfers). */
const navName = computed(() => route.meta.nav ?? String(route.name ?? ''))
const currentView = computed(() => {
  const name = navName.value
  return NAV.includes(name as (typeof NAV)[number]) ? t(`nav.${name}`) : ''
})
const stickyPage = computed(() => route.meta.stickyPage === true)

const sidebarOpen = ref(false)
watch(
  () => route.fullPath,
  () => (sidebarOpen.value = false),
)
</script>

<template>
  <div class="min-h-dvh lg:flex" :class="stickyPage && 'h-dvh overflow-hidden'">
    <!-- Mobile backdrop -->
    <div
      v-if="sidebarOpen"
      class="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
      aria-hidden="true"
      @click="sidebarOpen = false"
    />

    <aside
      class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0"
      :class="sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="px-5 py-5 text-lg font-semibold">{{ t('app.name') }}</div>
      <nav class="flex-1 space-y-1 overflow-y-auto px-3" :aria-label="t('nav.menu')">
        <RouterLink
          v-for="item in navItems"
          :key="item.name"
          :to="{ name: item.name }"
          class="flex min-h-11 items-center rounded-lg px-3 font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
          active-class="!bg-brand-600 !text-white"
          :class="navName === item.name && '!bg-brand-600 !text-white'"
        >
          <BaseIcon :name="item.icon" class="mr-3 size-5 shrink-0" />
          {{ item.label }}
        </RouterLink>
      </nav>
      <div class="border-t-2 border-black p-3">
        <RouterLink
          :to="{ name: 'pos' }"
          class="flex min-h-11 items-center justify-center rounded-lg bg-emerald-600 font-medium text-white hover:bg-emerald-700"
        >
          {{ t('nav.openPos') }}
        </RouterLink>
      </div>
    </aside>

    <div class="flex min-w-0 flex-1 flex-col" :class="stickyPage && 'h-full min-h-0 overflow-hidden'">
      <header
        class="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur"
      >
        <button
          type="button"
          class="grid size-11 place-items-center rounded-lg text-2xl hover:bg-slate-100 lg:hidden"
          :aria-label="t('nav.menu')"
          :aria-expanded="sidebarOpen"
          @click="sidebarOpen = !sidebarOpen"
        >
          ☰
        </button>
        <div
          class="flex min-w-0 flex-1 items-center gap-2 truncate text-sm text-slate-500"
          :aria-label="`${t('roles.ADMIN')} / ${currentView}`"
        >
          <span class="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700">
            {{ t('roles.ADMIN') }}
          </span>
          <span aria-hidden="true">/</span>
          <span class="truncate font-bold text-slate-800">{{ currentView }}</span>
        </div>
        <LanguageSwitcher />
        <UserMenu profile-to-settings />
      </header>

      <main class="flex-1 p-4 sm:p-6 lg:p-8" :class="stickyPage && 'flex min-h-0 flex-col overflow-hidden'">
        <RouterView />
      </main>
    </div>
  </div>
</template>

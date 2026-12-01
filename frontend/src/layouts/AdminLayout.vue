<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import dashboardIcon from '@/assets/icon/dashboard.png'
import debtIcon from '@/assets/icon/debt.png'
import memberIcon from '@/assets/icon/member.png'
import profileIcon from '@/assets/icon/profile.png'
import settingIcon from '@/assets/icon/setting.png'
import stockIcon from '@/assets/icon/stock.png'
import tranferIcon from '@/assets/icon/tranfer.png'
import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'

const { t } = useI18n()
const route = useRoute()

const NAV = [
  'dashboard',
  'stock',
  'transfers',
  'members',
  'debts',
  'users',
  'settings',
] as const

const NAV_ICONS: Partial<Record<(typeof NAV)[number], string>> = {
  dashboard: dashboardIcon,
  stock: stockIcon,
  transfers: tranferIcon,
  members: memberIcon,
  debts: debtIcon,
  users: profileIcon,
  settings: settingIcon,
}

// This layout is protected by the ADMIN route metadata.
const navItems = computed(() => NAV.map((name) => ({
  name,
  label: t(`nav.${name}`),
  icon: NAV_ICONS[name],
})))
const currentView = computed(() => {
  const name = String(route.name ?? '')
  return NAV.includes(name as (typeof NAV)[number]) ? t(`nav.${name}`) : ''
})

const sidebarOpen = ref(false)
watch(
  () => route.fullPath,
  () => (sidebarOpen.value = false),
)
</script>

<template>
  <div class="min-h-dvh lg:flex">
    <!-- Mobile backdrop -->
    <div
      v-if="sidebarOpen"
      class="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
      aria-hidden="true"
      @click="sidebarOpen = false"
    />

    <aside
      class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-900 text-slate-100 transition-transform lg:static lg:translate-x-0"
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
        >
          <img
            v-if="item.icon"
            :src="item.icon"
            alt=""
            aria-hidden="true"
            class="mr-3 size-5 shrink-0 object-contain brightness-0 invert"
          />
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

    <div class="flex min-w-0 flex-1 flex-col">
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

      <main class="flex-1 p-4 sm:p-6 lg:p-8">
        <RouterView />
      </main>
    </div>
  </div>
</template>

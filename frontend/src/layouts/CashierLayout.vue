<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'
import type { IconName } from '@/components/base/icons'
import AppHeader from '@/components/layout/AppHeader.vue'
import HeaderExchangeRate from '@/components/layout/HeaderExchangeRate.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import SidebarLink from '@/components/layout/SidebarLink.vue'
import { useSidebarCollapse } from '@/composables/useSidebarCollapse'
import { useAuthStore } from '@/stores/authStore'

/** Full-screen cashier shell: the same sidebar and top bar as the back office (AdminLayout). */
const { t } = useI18n()
const auth = useAuthStore()
const route = useRoute()

const LINKS: ReadonlyArray<{ name: string; label: string; icon: IconName }> = [
  { name: 'pos', label: 'nav.pos', icon: 'cart' },
  { name: 'posSales', label: 'nav.salesHistory', icon: 'history' },
  { name: 'posStock', label: 'nav.stock', icon: 'stock' },
  { name: 'posTransfers', label: 'nav.transfers', icon: 'transfer' },
  { name: 'posMembers', label: 'nav.members', icon: 'member' },
  { name: 'posSettings', label: 'nav.settings', icon: 'setting' },
]

/** The sidebar item for this page: its own name, or meta.nav (e.g. posTransferNew → posTransfers). */
const navName = computed(() => route.meta.nav ?? String(route.name ?? ''))
const currentLink = computed(() => LINKS.find((link) => link.name === navName.value))

const sidebarOpen = ref(false)
watch(
  () => route.fullPath,
  () => (sidebarOpen.value = false),
)
const { collapsed } = useSidebarCollapse()
</script>

<template>
  <div class="flex h-dvh overflow-hidden bg-slate-50">
    <AppSidebar v-model:open="sidebarOpen" v-model:collapsed="collapsed" tone="light">
      <SidebarLink
        tone="light"
        v-for="link in LINKS"
        :key="link.name"
        :to="{ name: link.name }"
        :icon="link.icon"
        :label="t(link.label)"
        :active="navName === link.name"
        :collapsed="collapsed"
      />
      <template #footer>
        <SidebarLink
          tone="light"
          v-if="auth.isAdmin"
          :to="{ name: 'dashboard' }"
          icon="dashboard"
          :label="t('nav.backOffice')"
          :collapsed="collapsed"
          cta
        />
        <p class="px-2 text-xs text-slate-400" :class="collapsed && 'lg:hidden'">
          {{ t('pos.shopCashier') }}
        </p>
      </template>
    </AppSidebar>
    <main class="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto xl:overflow-hidden">
      <AppHeader
        v-model:menu-open="sidebarOpen"
        :role="t('roles.CASHIER')"
        :page="currentLink ? t(currentLink.label) : ''"
      >
        <template #center><HeaderExchangeRate /></template>
        <LanguageSwitcher />
        <UserMenu v-if="auth.user" />
      </AppHeader>
      <div class="min-h-0 flex-1" :class="route.meta.padded && 'p-3 sm:p-4 lg:p-6'">
        <RouterView />
      </div>
    </main>
  </div>
</template>

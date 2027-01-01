<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import LanguageSwitcher from '@/components/LanguageSwitcher.vue'
import UserMenu from '@/components/auth/UserMenu.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'
import AppHeader from '@/components/layout/AppHeader.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import SidebarLink from '@/components/layout/SidebarLink.vue'
import SidebarLogoutButton from '@/components/layout/SidebarLogoutButton.vue'
import { useSidebarCollapse } from '@/composables/useSidebarCollapse'

const { t } = useI18n()
const route = useRoute()

type NavName =
  | 'reports'
  | 'dashboard'
  | 'salesHistory'
  | 'products'
  | 'categories'
  | 'units'
  | 'suppliers'
  | 'stock'
  | 'transfers'
  | 'members'
  | 'users'
  | 'activity'
  | 'settings'

/** A page link, or a group that opens a list of page links (it has no page of its own). */
type NavEntry =
  | { kind: 'link'; name: NavName; icon: IconName }
  | { kind: 'group'; key: 'catalog'; icon: IconName; children: NavName[] }

const NAV: NavEntry[] = [
  { kind: 'link', name: 'dashboard', icon: 'dashboard' },
  { kind: 'link', name: 'salesHistory', icon: 'history' },
  {
    kind: 'group',
    key: 'catalog',
    icon: 'product',
    children: ['products', 'categories', 'units', 'suppliers'],
  },
  { kind: 'link', name: 'stock', icon: 'stock' },
  { kind: 'link', name: 'transfers', icon: 'transfer' },
  { kind: 'link', name: 'members', icon: 'member' },
  { kind: 'link', name: 'users', icon: 'user' },
  { kind: 'link', name: 'activity', icon: 'activity' },
  { kind: 'link', name: 'settings', icon: 'setting' },
]

const NAV_NAMES = new Set<string>(
  NAV.flatMap((entry) => (entry.kind === 'link' ? [entry.name] : entry.children)),
)

/** The sidebar item for this page: its own name, or meta.nav (e.g. transferNew → transfers). */
const navName = computed(() => route.meta.nav ?? String(route.name ?? ''))
const currentView = computed(() => (NAV_NAMES.has(navName.value) ? t(`nav.${navName.value}`) : ''))

/** Open groups. A group opens by itself when you land on one of its pages, and stays as you left it otherwise. */
const openGroups = ref(new Set<string>())
watch(
  navName,
  (name) => {
    for (const entry of NAV) {
      if (entry.kind === 'group' && entry.children.includes(name as NavName)) {
        openGroups.value.add(entry.key)
      }
    }
  },
  { immediate: true },
)
function toggleGroup(key: string) {
  if (!openGroups.value.delete(key)) openGroups.value.add(key)
}
const groupActive = (children: NavName[]) => children.includes(navName.value as NavName)

const stickyPage = computed(() => route.meta.stickyPage === true)

const sidebarOpen = ref(false)
watch(
  () => route.fullPath,
  () => (sidebarOpen.value = false),
)

const { collapsed } = useSidebarCollapse()

/** A closed sidebar has no room for a group's list: clicking the group opens the sidebar and the group. */
function onGroupClick(key: string) {
  if (collapsed.value) {
    collapsed.value = false
    openGroups.value.add(key)
  } else {
    toggleGroup(key)
  }
}
</script>

<template>
  <div class="min-h-dvh lg:flex" :class="stickyPage && 'h-dvh overflow-hidden'">
    <AppSidebar v-model:open="sidebarOpen" v-model:collapsed="collapsed" tone="light">
      <template v-for="entry in NAV" :key="entry.kind === 'link' ? entry.name : entry.key">
        <SidebarLink
          tone="light"
          v-if="entry.kind === 'link'"
          :to="{ name: entry.name }"
          :icon="entry.icon"
          :label="t(`nav.${entry.name}`)"
          :active="navName === entry.name"
          :collapsed="collapsed"
        />
        <div v-else>
          <button
            type="button"
            class="flex min-h-11 w-full items-center rounded-lg px-3 font-semibold hover:bg-slate-50 hover:text-brand-700"
            :class="[
              groupActive(entry.children) ? 'text-brand-700' : 'text-slate-600',
              collapsed && 'lg:justify-center',
              collapsed && groupActive(entry.children) && 'lg:bg-brand-50',
            ]"
            :aria-expanded="openGroups.has(entry.key)"
            :aria-controls="`nav-group-${entry.key}`"
            :title="collapsed ? t(`nav.${entry.key}`) : undefined"
            @click="onGroupClick(entry.key)"
          >
            <BaseIcon
              :name="entry.icon"
              class="mr-3 size-5 shrink-0"
              :class="collapsed && 'lg:mr-0'"
            />
            <span class="flex-1 text-left" :class="collapsed && 'lg:sr-only'">
              {{ t(`nav.${entry.key}`) }}
            </span>
            <BaseIcon
              name="chevron-down"
              class="size-4 shrink-0 transition-transform"
              :class="[openGroups.has(entry.key) && 'rotate-180', collapsed && 'lg:hidden']"
            />
          </button>
          <div
            v-show="openGroups.has(entry.key)"
            :id="`nav-group-${entry.key}`"
            class="mt-1 space-y-1"
            :class="collapsed && 'lg:hidden'"
          >
            <RouterLink
              v-for="child in entry.children"
              :key="child"
              :to="{ name: child }"
              class="flex min-h-11 items-center rounded-lg pr-3 pl-11 font-semibold text-slate-600 hover:bg-slate-50 hover:text-brand-700"
              :class="navName === child && '!bg-brand-50 !text-brand-700'"
            >
              {{ t(`nav.${child}`) }}
            </RouterLink>
          </div>
        </div>
      </template>
      <template #footer>
        <SidebarLink
          tone="light"
          :to="{ name: 'pos' }"
          icon="cart"
          :label="t('nav.openPos')"
          :collapsed="collapsed"
        />
        <SidebarLogoutButton :collapsed="collapsed" />
      </template>
    </AppSidebar>

    <div
      class="flex min-w-0 flex-1 flex-col"
      :class="stickyPage && 'h-full min-h-0 overflow-hidden'"
    >
      <AppHeader
        v-model:menu-open="sidebarOpen"
        :role="t('roles.ADMIN')"
        :page="currentView"
        gutter="px-4 sm:px-6 lg:px-8"
      >
        <LanguageSwitcher />
        <span class="mx-1 h-8 w-px shrink-0 bg-slate-300" aria-hidden="true" />
        <UserMenu profile-to-settings />
      </AppHeader>

      <main
        class="flex-1 p-4 pt-0 [--page-pad:1rem] sm:p-6 sm:pt-0 sm:[--page-pad:1.5rem] lg:p-8 lg:pt-0 lg:[--page-pad:2rem]"
        :class="stickyPage && 'flex min-h-0 flex-col overflow-hidden'"
      >
        <RouterView />
      </main>
    </div>
  </div>
</template>

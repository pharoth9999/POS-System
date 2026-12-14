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

type NavName =
  | 'reports'
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'units'
  | 'stock'
  | 'transfers'
  | 'members'
  | 'debts'
  | 'users'
  | 'settings'

/** A page link, or a group that opens a list of page links (it has no page of its own). */
type NavEntry =
  | { kind: 'link'; name: NavName; icon: IconName }
  | { kind: 'group'; key: 'catalog'; icon: IconName; children: NavName[] }

const NAV: NavEntry[] = [
  { kind: 'link', name: 'dashboard', icon: 'dashboard' },
  { kind: 'link', name: 'reports', icon: 'dashboard' },
  { kind: 'group', key: 'catalog', icon: 'product', children: ['products', 'categories', 'units'] },
  { kind: 'link', name: 'stock', icon: 'stock' },
  { kind: 'link', name: 'transfers', icon: 'transfer' },
  { kind: 'link', name: 'members', icon: 'member' },
  { kind: 'link', name: 'debts', icon: 'debt' },
  { kind: 'link', name: 'users', icon: 'user' },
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
      class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white text-slate-700 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0"
      :class="sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <div class="px-5 py-5 text-lg font-semibold">{{ t('app.name') }}</div>
      <nav class="flex-1 space-y-1 overflow-y-auto px-3" :aria-label="t('nav.menu')">
        <template v-for="entry in NAV" :key="entry.kind === 'link' ? entry.name : entry.key">
          <RouterLink
            v-if="entry.kind === 'link'"
            :to="{ name: entry.name }"
            class="flex min-h-11 items-center rounded-lg px-3 font-semibold text-slate-600 hover:bg-slate-50 hover:text-blue-700"
            active-class="!bg-blue-50 !text-blue-700"
            :class="navName === entry.name && '!bg-blue-50 !text-blue-700'"
          >
            <BaseIcon :name="entry.icon" class="mr-3 size-5 shrink-0" />
            {{ t(`nav.${entry.name}`) }}
          </RouterLink>
          <div v-else>
            <button
              type="button"
              class="flex min-h-11 w-full items-center rounded-lg px-3 font-semibold hover:bg-slate-50 hover:text-blue-700"
              :class="groupActive(entry.children) ? 'text-blue-700' : 'text-slate-600'"
              :aria-expanded="openGroups.has(entry.key)"
              :aria-controls="`nav-group-${entry.key}`"
              @click="toggleGroup(entry.key)"
            >
              <BaseIcon :name="entry.icon" class="mr-3 size-5 shrink-0" />
              <span class="flex-1 text-left">{{ t(`nav.${entry.key}`) }}</span>
              <BaseIcon
                name="chevron-down"
                class="size-4 shrink-0 transition-transform"
                :class="openGroups.has(entry.key) && 'rotate-180'"
              />
            </button>
            <div
              v-show="openGroups.has(entry.key)"
              :id="`nav-group-${entry.key}`"
              class="mt-1 space-y-1"
            >
              <RouterLink
                v-for="child in entry.children"
                :key="child"
                :to="{ name: child }"
                class="flex min-h-11 items-center rounded-lg pr-3 pl-11 font-semibold text-slate-600 hover:bg-slate-50 hover:text-blue-700"
                active-class="!bg-blue-50 !text-blue-700"
                :class="navName === child && '!bg-blue-50 !text-blue-700'"
              >
                {{ t(`nav.${child}`) }}
              </RouterLink>
            </div>
          </div>
        </template>
      </nav>
      <div class="border-t border-slate-200 p-3">
        <RouterLink
          :to="{ name: 'pos' }"
          class="flex min-h-11 items-center justify-center rounded-lg bg-brand-600 font-medium text-white hover:bg-brand-700"
        >
          {{ t('nav.openPos') }}
        </RouterLink>
      </div>
    </aside>

    <div
      class="flex min-w-0 flex-1 flex-col"
      :class="stickyPage && 'h-full min-h-0 overflow-hidden'"
    >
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
          <span
            class="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700"
          >
            {{ t('roles.ADMIN') }}
          </span>
          <span aria-hidden="true">/</span>
          <span class="truncate font-bold text-slate-800">{{ currentView }}</span>
        </div>
        <LanguageSwitcher />
        <UserMenu profile-to-settings />
      </header>

      <main
        class="flex-1 p-4 sm:p-6 lg:p-8"
        :class="stickyPage && 'flex min-h-0 flex-col overflow-hidden'"
      >
        <RouterView />
      </main>
    </div>
  </div>
</template>

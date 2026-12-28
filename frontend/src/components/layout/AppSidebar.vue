<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * The left sidebar shared by AdminLayout and CashierLayout.
 * - `v-model:open`: the mobile drawer (below lg), opened by AppHeader's ☰ button.
 * - `v-model:collapsed`: desktop icons-only mode (see useSidebarCollapse), toggled here.
 * Slots get `{ collapsed }`: the default slot holds the nav items (SidebarLink),
 * `footer` the bottom button under the black divider.
 */
const open = defineModel<boolean>('open', { default: false })
const collapsed = defineModel<boolean>('collapsed', { default: false })
const { t } = useI18n()
withDefaults(defineProps<{ tone?: 'dark' | 'light' }>(), { tone: 'dark' })
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-30 bg-slate-900/40 lg:hidden print:hidden"
    aria-hidden="true"
    @click="open = false"
  />
  <aside
    class="fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col transition-[translate,width] lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 print:hidden"
    :class="[
      open ? 'translate-x-0' : '-translate-x-full',
      collapsed && 'lg:w-18',
      tone === 'light'
        ? 'bg-white text-slate-700'
        : 'bg-slate-900 text-slate-100',
    ]"
    data-testid="sidebar"
    :data-collapsed="collapsed"
  >
    <div
      class="flex items-center gap-2 py-3 pr-3 pl-5 border-b border-slate-200 lg:gap-3 lg:pl-4 mb-5"
      :class="collapsed && 'lg:justify-center lg:px-3'"
    >
      <span class="flex-1 truncate text-lg font-semibold" :class="collapsed && 'lg:hidden'">
        {{ t('app.name') }}
      </span>
      <button
        type="button"
        class="hidden size-11 shrink-0 place-items-center rounded-lg lg:grid"
        :class="
          tone === 'light'
            ? 'text-slate-600 hover:bg-slate-50 hover:text-brand-700'
            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
        "
        :aria-label="collapsed ? t('nav.expand') : t('nav.collapse')"
        :title="collapsed ? t('nav.expand') : t('nav.collapse')"
        :aria-expanded="!collapsed"
        data-testid="sidebar-toggle"
        @click="collapsed = !collapsed"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
          class="size-5 transition-transform"
          :class="collapsed && 'rotate-180'"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M9 3v18M16 15l-3-3 3-3" />
        </svg>
      </button>
    </div>
    <nav
      class="flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-3"
      :aria-label="t('nav.menu')"
    >
      <slot :collapsed="collapsed" />
    </nav>
    <div
      v-if="$slots.footer"
      class="space-y-2 p-3"
      :class="tone === 'light' ? 'border-t border-slate-200' : 'border-t-2 border-black'"
    >
      <slot name="footer" :collapsed="collapsed" />
    </div>
  </aside>
</template>

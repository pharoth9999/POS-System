<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * The white top bar shared by AdminLayout and CashierLayout: the ☰ button that opens the
 * mobile sidebar (`v-model:menu-open`), the "Role / Page" breadcrumb, a `center` slot
 * (the exchange rate) and a default slot
 * for the right side (language switcher, user menu).
 */
const props = defineProps<{ role: string; page: string }>()
const menuOpen = defineModel<boolean>('menuOpen', { default: false })
const { t } = useI18n()
</script>

<template>
  <header
    class="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 bg-white/90 px-2 py-2 backdrop-blur sm:gap-3 sm:px-4 sm:py-3"
  >
    <button
      type="button"
      class="grid size-11 shrink-0 place-items-center rounded-lg text-2xl hover:bg-slate-100 lg:hidden"
      :aria-label="t('nav.menu')"
      :aria-expanded="menuOpen"
      @click="menuOpen = !menuOpen"
    >
      ☰
    </button>
    <div
      class="flex min-w-0 flex-1 items-center gap-2 truncate text-xs text-slate-500 sm:text-sm"
      :aria-label="`${props.role} / ${props.page}`"
    >
      <span
        class="hidden shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700 sm:inline-flex"
      >
        {{ props.role }}
      </span>
      <span class="hidden sm:inline" aria-hidden="true">/</span>
      <span class="truncate font-bold text-slate-800">{{ props.page }}</span>
    </div>
    <div v-if="$slots.center" class="flex shrink-0 justify-center">
      <slot name="center" />
    </div>
    <div class="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 sm:gap-2"
      :class="$slots.center && 'flex-1'">
      <slot />
    </div>
  </header>
</template>

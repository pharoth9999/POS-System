<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * The white top bar shared by AdminLayout and CashierLayout: the ☰ button that opens the
 * mobile sidebar (`v-model:menu-open`), the page title, a `center` slot
 * (the exchange rate) and a default slot
 * for the right side (language switcher, user menu).
 */
const props = defineProps<{ role: string; page: string; gutter?: string }>()
const menuOpen = defineModel<boolean>('menuOpen', { default: false })
const { t } = useI18n()

/**
 * Publishes the bar's real height as `--app-header-h`, so `h-page` (main.css) fills exactly the
 * rest of the screen whatever the bar holds.
 */
const bar = useTemplateRef<HTMLElement>('bar')
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!bar.value || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--app-header-h', `${bar.value?.offsetHeight ?? 0}px`)
  })
  observer.observe(bar.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <header
    ref="bar"
    class="sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-2 bg-slate-50 py-2 sm:gap-3 sm:py-3 print:hidden"
    :class="props.gutter ?? 'px-2 sm:px-4'"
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
    <div class="min-w-0 flex-1" :aria-label="`${props.role} / ${props.page}`">
      <h1 class="truncate text-xl font-bold leading-7 text-slate-900 sm:text-2xl py-2">{{ props.page }}</h1>
    </div>
    <!-- On a phone it takes its own line, so the rest stays on one. -->
    <div v-if="$slots.center" class="flex shrink-0 justify-center max-sm:order-last max-sm:w-full">
      <slot name="center" />
    </div>
    <div class="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 sm:gap-2"
      :class="$slots.center && 'sm:flex-1'">
      <slot />
    </div>
  </header>
</template>

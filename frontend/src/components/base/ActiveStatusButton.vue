<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * The Active / Inactive pill in a list's Status column (Products, Categories, Units, Suppliers).
 * It's a button: a click emits `toggle`, and the page asks to deactivate or activate.
 */
defineProps<{ active: boolean; name: string; disabled?: boolean }>()
defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="inline-flex min-h-7 min-w-16 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium disabled:opacity-60"
    :class="
      active
        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
    "
    :aria-label="`${t(active ? 'catalog.deactivate' : 'catalog.activate')}: ${name}`"
    :disabled="disabled"
    @click="$emit('toggle')"
  >
    <!-- Same pill as the Users status: a dot, then the word. -->
    <span class="size-1.5 rounded-full" :class="active ? 'bg-emerald-500' : 'bg-slate-400'" />
    {{ t(active ? 'catalog.active' : 'catalog.inactive') }}
  </button>
</template>

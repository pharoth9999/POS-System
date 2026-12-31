<script setup lang="ts">
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * The alert above a table ("3 products are at or below minimum stock"). Clicking it filters the
 * table to what it counts; `pressed` shows that filter is on. Amber for a warning (the default),
 * the brand colour for news, e.g. transfers in transit.
 */
const props = withDefaults(
  defineProps<{
    icon: IconName
    message: string
    action: string
    pressed: boolean
    tone?: 'warning' | 'brand'
  }>(),
  { tone: 'warning' },
)

const TONES = {
  warning: {
    box: 'bg-amber-50 text-amber-900 hover:bg-amber-100',
    off: 'border-amber-200',
    on: 'border-amber-500 ring-1 ring-amber-500',
  },
  brand: {
    box: 'bg-brand-50 text-brand-600 hover:bg-brand-100',
    off: 'border-brand-600',
    on: 'border-brand-600 ring-1 ring-brand-600',
  },
}
</script>

<template>
  <button
    type="button"
    :aria-pressed="pressed"
    class="mx-4 flex min-h-11 shrink-0 items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-semibold transition-colors"
    :class="[TONES[props.tone].box, pressed ? TONES[props.tone].on : TONES[props.tone].off]"
  >
    <BaseIcon :name="icon" class="size-5" />
    <span class="flex-1">{{ message }}</span>
    <span class="underline">{{ action }}</span>
  </button>
</template>

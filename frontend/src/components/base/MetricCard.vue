<script setup lang="ts">
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * A summary figure: a tinted circle with an icon, and the label and value in that colour.
 * The `action` slot holds a button on the right (Pay debt on the member page).
 */
defineProps<{
  icon: IconName
  label: string
  value: string
  tone: keyof typeof TONES
  note?: string
}>()

const TONES = {
  blue: { circle: 'bg-blue-100 text-blue-600', text: 'text-blue-600' },
  green: { circle: 'bg-green-100 text-green-600', text: 'text-green-600' },
  red: { circle: 'bg-red-100 text-red-600', text: 'text-red-600' },
  purple: { circle: 'bg-purple-100 text-purple-600', text: 'text-purple-600' },
}
</script>

<template>
  <article class="min-w-0 rounded-xl border border-slate-200 bg-white">
    <div
      class="flex h-full flex-wrap items-center justify-between gap-4 p-3.5 sm:p-[18px] min-[1440px]:p-5"
    >
      <span class="flex min-w-0 items-center gap-4">
        <span
          class="grid size-16 shrink-0 place-items-center rounded-full"
          :class="TONES[tone].circle"
          ><BaseIcon :name="icon" class="size-6"
        /></span>
        <span class="min-w-0">
          <span class="block text-sm leading-normal font-medium" :class="TONES[tone].text">{{
            label
          }}</span>
          <span
            class="mt-0.5 block text-xl leading-[1.3] font-bold [overflow-wrap:anywhere] tabular-nums sm:text-[clamp(22px,1.6vw,26px)]"
            :class="TONES[tone].text"
            >{{ value }}</span
          >
          <span v-if="note" class="mt-1 block text-xs text-slate-500">{{ note }}</span>
        </span>
      </span>
      <slot name="action" />
    </div>
  </article>
</template>

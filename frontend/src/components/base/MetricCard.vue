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
  <article class="@container min-w-0 rounded-xl border border-slate-200 bg-white">
    <div
      class="flex h-full flex-wrap items-center justify-between gap-4 p-3.5 sm:p-[18px] min-[1440px]:p-5"
    >
      <!-- A narrow card (a phone): icon and label on one line, the amount under them at full width.
           A wider one: the icon on the left, label and amount beside it. -->
      <span
        class="grid min-w-0 flex-auto grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 @min-[15rem]:gap-x-4 @min-[15rem]:gap-y-0.5"
      >
        <span
          class="grid size-10 place-items-center rounded-full @min-[15rem]:size-16"
          :class="[
            TONES[tone].circle,
            note ? '@min-[15rem]:row-span-3' : '@min-[15rem]:row-span-2',
          ]"
          ><BaseIcon :name="icon" class="size-5 @min-[15rem]:size-6"
        /></span>
        <span
          class="text-sm leading-normal font-medium @min-[15rem]:self-end"
          :class="TONES[tone].text"
          >{{ label }}</span
        >
        <span
          class="col-span-2 text-center text-xl leading-[1.3] font-bold [overflow-wrap:anywhere] tabular-nums sm:text-[clamp(22px,1.6vw,26px)] @min-[15rem]:col-span-1 @min-[15rem]:col-start-2 @min-[15rem]:self-start @min-[15rem]:text-left"
          :class="TONES[tone].text"
          >{{ value }}</span
        >
        <span
          v-if="note"
          class="col-span-2 text-center text-xs text-slate-500 @min-[15rem]:col-span-1 @min-[15rem]:col-start-2 @min-[15rem]:text-left"
          >{{ note }}</span
        >
      </span>
      <slot name="action" />
    </div>
  </article>
</template>

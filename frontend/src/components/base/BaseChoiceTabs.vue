<script setup lang="ts" generic="T extends string">
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * A short list of choices as tiles side by side, instead of a dropdown (e.g. Cash / KHQR). The
 * chosen one has a brand border and text. `symbol` is a text mark (a currency sign) instead of an icon.
 */
defineProps<{
  label: string
  options: ReadonlyArray<{ value: T; label: string; icon?: IconName; symbol?: string }>
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div role="group" :aria-label="label">
    <p class="text-sm font-medium text-slate-700">{{ label }}</p>
    <div class="mt-1 grid auto-cols-fr grid-flow-col gap-3">
      <BaseButton
        v-for="option in options"
        :key="option.value"
        variant="secondary"
        class="min-h-14"
        :class="model === option.value && '!text-brand-600 !ring-2 !ring-brand-600'"
        :aria-pressed="model === option.value"
        :data-value="option.value"
        @click="model = option.value"
      >
        <BaseIcon v-if="option.icon" :name="option.icon" class="size-5" />
        <span v-if="option.symbol" aria-hidden="true">{{ option.symbol }}</span>
        {{ option.label }}
      </BaseButton>
    </div>
  </div>
</template>

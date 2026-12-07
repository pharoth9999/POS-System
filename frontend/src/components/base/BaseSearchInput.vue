<script setup lang="ts">
import BaseIcon from '@/components/base/BaseIcon.vue'

defineOptions({ inheritAttrs: false })

const model = defineModel<string>({ default: '' })
defineProps<{
  /** Already translated. Read by screen readers; the placeholder shows it on screen. */
  label: string
  placeholder?: string
}>()
</script>

<template>
  <label class="relative block min-w-0" :class="$attrs.class">
    <span class="sr-only">{{ label }}</span>
    <span
      class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-slate-400"
      aria-hidden="true"
    >
      <BaseIcon name="search" class="size-4" />
    </span>
    <input
      v-model="model"
      type="search"
      maxlength="100"
      v-bind="{ ...$attrs, class: undefined }"
      :placeholder="placeholder ?? label"
      class="min-h-11 w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
    />
  </label>
</template>

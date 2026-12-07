<script setup lang="ts">
import { useId } from 'vue'

defineOptions({ inheritAttrs: false })

const model = defineModel<string>({ default: '' })
defineProps<{
  label: string
  error?: string | null
  required?: boolean
  disabled?: boolean
}>()

const id = useId()
const errorId = `${id}-error`
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium text-slate-700">{{ label }}</label>
    <select
      :id="id"
      v-model="model"
      v-bind="$attrs"
      :required="required"
      :disabled="disabled"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? errorId : undefined"
      class="min-h-11 w-full rounded-lg border bg-white px-3 text-base text-slate-900 shadow-xs outline-none focus:ring-2 disabled:bg-slate-100"
      :class="
        error
          ? 'border-red-500 focus:border-red-500 focus:ring-red-200'
          : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100'
      "
    >
      <slot />
    </select>
    <p v-if="error" :id="errorId" class="text-sm text-red-600">{{ error }}</p>
  </div>
</template>

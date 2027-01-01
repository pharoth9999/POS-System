<script setup lang="ts" generic="T extends string">
/**
 * A two-sided pill: the filled half slides to the chosen side, and clicking a side picks it.
 * `small` is a round pill that looks 32px tall (each side's `before:` keeps the touch target 44px);
 * otherwise the corners are those of the fields and buttons beside it.
 */
defineProps<{
  label: string
  options: [{ value: T; label: string; lang?: string }, { value: T; label: string; lang?: string }]
  small?: boolean
}>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <div
    class="relative grid shrink-0 auto-cols-fr grid-flow-col border border-brand-600 bg-white"
    :class="small ? 'rounded-full' : 'rounded-lg'"
    role="group"
    :aria-label="label"
  >
    <span
      class="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-brand-600 transition-transform duration-200"
      :class="[small ? 'rounded-full' : 'rounded-[7px]', model === options[1].value && 'translate-x-full']"
      aria-hidden="true"
    />
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :lang="option.lang"
      class="relative font-bold whitespace-nowrap transition-colors"
      :class="[
        small
          ? 'min-h-8 min-w-11 rounded-full px-2 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5'
          : 'min-h-11 min-w-20 rounded-[7px] px-4 text-sm',
        model === option.value ? 'text-white' : 'text-brand-600 hover:bg-brand-50',
      ]"
      :aria-pressed="model === option.value"
      :data-value="option.value"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </div>
</template>

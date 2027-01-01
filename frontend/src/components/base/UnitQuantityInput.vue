<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { joinStock, splitStock, unitName } from '@/utils/quantity'
import type { MiniUnitProduct } from '@/types'
import { useSettingsStore } from '@/stores/settingsStore'

/**
 * A quantity of a product with a mini unit, typed as two boxes: "3 Case" and "21 Can". The model is
 * one number in the smallest unit (93 cans), as the API takes it; an unreadable box makes it ''.
 * Products without a mini unit keep their usual single box.
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{
  product: MiniUnitProduct
  /** For screen readers, before the unit: "Quantity of Orange juice". */
  label: string
  invalid?: boolean
}>()
const settings = useSettingsStore()

const main = ref('')
const mini = ref('')
const perUnit = computed(() => props.product.miniPerUnit ?? 1)
const joined = computed(() => joinStock(main.value, mini.value, perUnit.value) ?? '')
const boxes = computed(() => [
  { key: 'main', value: main, unit: unitName(props.product.unit, settings.locale) },
  { key: 'mini', value: mini, unit: unitName(props.product.miniUnit, settings.locale) },
])

// Split only when the value came from outside, so typing "30" cans isn't rewritten as 1 case + 6.
watch(
  [model, perUnit],
  () => {
    if (model.value === joined.value && (main.value || mini.value)) return
    const parts = splitStock(model.value, perUnit.value)
    main.value = parts?.main ?? ''
    mini.value = parts?.mini ?? ''
  },
  { immediate: true },
)

function type(box: { value: string }, event: Event) {
  box.value = (event.target as HTMLInputElement).value
  model.value = joined.value
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <label
      v-for="box in boxes"
      :key="box.key"
      class="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-lg border bg-white px-2 focus-within:ring-2"
      :class="
        invalid
          ? 'border-red-500 focus-within:ring-red-200'
          : 'border-slate-300 focus-within:border-brand-500 focus-within:ring-brand-100'
      "
    >
      <input
        class="tabular w-full min-w-8 bg-transparent text-right font-semibold outline-none"
        inputmode="decimal"
        :value="box.value.value"
        :aria-label="`${label} (${box.unit})`"
        :aria-invalid="invalid || undefined"
        :data-testid="`quantity-${box.key}`"
        @input="type(box.value, $event)"
      />
      <span class="shrink-0 text-xs text-slate-500">{{ box.unit }}</span>
    </label>
  </div>
</template>

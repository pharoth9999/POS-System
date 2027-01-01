<script setup lang="ts">
/**
 * One chosen product in a list: "name • code", a line under it (`default` slot), then − , the
 * quantity box (and + when `increaseLabel` is given) and the trash. The `quantity` slot replaces − and the box (UnitQuantityInput). The Sell screen's cart and Request stock use it.
 */
import BaseIcon from './BaseIcon.vue'

defineProps<{
  name: string
  code?: string
  quantity: string
  decreaseLabel: string
  quantityLabel: string
  removeLabel: string
  /** Adds a + after the box, and names it. */
  increaseLabel?: string
  /** A text box with a decimal keypad instead of a number input. */
  text?: boolean
  invalid?: boolean
}>()

const emit = defineEmits<{
  decrease: []
  increase: []
  remove: []
  /** Every keystroke. */
  input: [value: string]
  /** When the box is left; the element lets the parent put the old value back. */
  change: [value: string, element: HTMLInputElement]
}>()

const element = (event: Event) => event.target as HTMLInputElement
</script>

<template>
  <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-slate-100 py-3">
    <div class="min-w-0">
      <strong class="block truncate text-sm text-slate-900"
        >{{ name
        }}<span v-if="code" class="font-bold" data-testid="line-code"> • {{ code }}</span></strong
      >
      <div class="mt-1 text-xs text-slate-500">
        <slot />
      </div>
    </div>
    <div class="flex items-center gap-1">
      <slot name="quantity">
      <button
        type="button"
        class="size-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
        :aria-label="decreaseLabel"
        @click="emit('decrease')"
      >
        −
      </button>
      <input
        class="tabular h-9 w-12 rounded-lg border border-slate-200 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        :type="text ? 'text' : 'number'"
        :inputmode="text ? 'decimal' : undefined"
        :min="text ? undefined : '0.001'"
        :step="text ? undefined : '0.001'"
        :aria-label="quantityLabel"
        :aria-invalid="invalid || undefined"
        :value="quantity"
        @input="emit('input', element($event).value)"
        @change="emit('change', element($event).value, element($event))"
      />
      <button
        v-if="increaseLabel"
        type="button"
        class="size-9 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
        :aria-label="increaseLabel"
        @click="emit('increase')"
      >
        +
      </button>
      </slot>
      <button
        type="button"
        class="size-9 rounded-lg text-lg text-red-600 hover:bg-red-50"
        :aria-label="removeLabel"
        @click="emit('remove')"
      >
        <BaseIcon name="trash" class="mx-auto size-4" />
      </button>
    </div>
  </div>
</template>

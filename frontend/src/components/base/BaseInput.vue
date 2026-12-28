<script setup lang="ts">
import OptionalMark from '@/components/base/OptionalMark.vue'
import RequiredMark from '@/components/base/RequiredMark.vue'
import { computed, useId } from 'vue'
import { groupDigits, ungroupDigits } from '@/utils/numberInput'

defineOptions({ inheritAttrs: false })

const model = defineModel<string>({ default: '' })

const props = withDefaults(
  defineProps<{
    label?: string
    type?: string
    /** Already-translated error text. When set, the input is marked invalid. */
    error?: string | null
    hint?: string
    required?: boolean
    /** Shows "(optional)" after the label. */
    optional?: boolean
    disabled?: boolean
    /**
     * Show thousands commas while typing ("1,213,432"). The model stays without commas ("1213432"),
     * so it can be validated and sent as is. For quantity and money inputs with `type="text"`.
     */
    grouped?: boolean
  }>(),
  {
    label: '',
    type: 'text',
    error: null,
    hint: '',
    required: false,
    optional: false,
    disabled: false,
    grouped: false,
  },
)

const id = useId()
const messageId = `${id}-message`
const message = computed(() => props.error || props.hint)

/** Grouped mode: store the value without commas, show it with them, and keep the caret on the same digit. */
function onGroupedInput(event: Event) {
  const input = event.target as HTMLInputElement
  const caret = input.selectionStart ?? input.value.length
  const charsBeforeCaret = ungroupDigits(input.value.slice(0, caret)).length
  const raw = ungroupDigits(input.value)
  model.value = raw
  const shown = groupDigits(raw)
  input.value = shown
  let position = 0
  for (let seen = 0; position < shown.length && seen < charsBeforeCaret; position++) {
    if (shown[position] !== ',') seen++
  }
  input.setSelectionRange(position, position)
}
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label v-if="label" :for="id" class="text-sm font-medium text-slate-700">
      {{ label }} <RequiredMark v-if="required" />
      <OptionalMark v-else-if="optional" />
    </label>
    <input
      v-if="grouped"
      :id="id"
      :value="groupDigits(model)"
      v-bind="$attrs"
      :type="type"
      :required="required"
      :disabled="disabled"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="message ? messageId : undefined"
      class="min-h-11 rounded-lg border bg-white px-3 text-base text-slate-900 shadow-xs outline-none transition-colors placeholder:text-slate-400 focus:ring-2 disabled:bg-slate-100"
      :class="
        error
          ? 'border-red-500 focus:border-red-500 focus:ring-red-200'
          : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100'
      "
      @input="onGroupedInput"
    />
    <input
      v-else
      :id="id"
      v-model="model"
      v-bind="$attrs"
      :type="type"
      :required="required"
      :disabled="disabled"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="message ? messageId : undefined"
      class="min-h-11 rounded-lg border bg-white px-3 text-base text-slate-900 shadow-xs outline-none transition-colors placeholder:text-slate-400 focus:ring-2 disabled:bg-slate-100"
      :class="
        error
          ? 'border-red-500 focus:border-red-500 focus:ring-red-200'
          : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100'
      "
    />
    <p
      v-if="message"
      :id="messageId"
      class="text-sm"
      :class="error ? 'text-red-600' : 'text-slate-500'"
    >
      {{ message }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * A small icon button for a list row (pencil, key, power, trash) with a tooltip that pops up on
 * hover and keyboard focus. The tooltip shows `hint` when given (e.g. why delete is off:
 * "Used by 3 products"), otherwise `label`. It's teleported to <body> with fixed positioning, so
 * a table's scroll box or sticky header can't clip it. It also shows on a disabled button: the
 * pointer lands on the wrapper because a disabled button takes no pointer events.
 */
const props = withDefaults(
  defineProps<{
    icon: IconName
    /** What the icon does, shown in the tooltip ("Edit"). Already translated. */
    label: string
    /** What it acts on: screen readers hear "Edit: Baby Fan". */
    name?: string
    /** Text for the tooltip instead of the label, e.g. the reason a disabled delete is off. */
    hint?: string
    tone?: 'brand' | 'red' | 'emerald'
    disabled?: boolean
    iconClass?: string
  }>(),
  { name: undefined, hint: undefined, tone: 'brand', disabled: false, iconClass: 'size-4' },
)
defineEmits<{ click: [] }>()

const TONES = {
  brand: 'text-brand-600 hover:bg-brand-50',
  red: 'text-red-600 hover:bg-red-50',
  emerald: 'text-emerald-600 hover:bg-emerald-50',
} as const

const hintId = useId()
const wrapper = ref<HTMLElement | null>(null)
const position = ref<{ top: number; left: number; below: boolean } | null>(null)
const tooltip = computed(() => props.hint ?? props.label)
const accessibleName = computed(() => (props.name ? `${props.label}: ${props.name}` : props.label))

function show() {
  const box = wrapper.value?.getBoundingClientRect()
  if (!box) return
  // Above the icon, or below it when there isn't room (the first row under the page header).
  const below = box.top < 44
  position.value = {
    top: below ? box.bottom + 6 : box.top - 6,
    left: box.left + box.width / 2,
    below,
  }
  // A fixed tooltip would stay behind if the table scrolls under it.
  window.addEventListener('scroll', hide, true)
}
function hide() {
  position.value = null
  window.removeEventListener('scroll', hide, true)
}
onBeforeUnmount(hide)
</script>

<template>
  <span
    ref="wrapper"
    class="relative inline-flex"
    :class="disabled && 'cursor-not-allowed'"
    @mouseenter="show"
    @mouseleave="hide"
    @focusin="show"
    @focusout="hide"
  >
    <button
      type="button"
      class="grid size-6 place-items-center rounded-lg disabled:pointer-events-none disabled:opacity-40"
      :class="TONES[tone]"
      :aria-label="accessibleName"
      :aria-describedby="hint ? hintId : undefined"
      :disabled="disabled"
      @click="$emit('click')"
    >
      <BaseIcon :name="icon" :class="iconClass" />
    </button>
    <span v-if="hint" :id="hintId" class="sr-only">{{ hint }}</span>
    <Teleport to="body">
      <span
        v-if="position"
        role="tooltip"
        class="pointer-events-none fixed z-[70] max-w-64 -translate-x-1/2 rounded-md px-2 py-1 text-xs leading-relaxed font-medium text-white shadow-lg"
        :class="[
          // Dangerous actions (delete, deactivate) get a red tooltip; the rest the primary colour.
          tone === 'red' ? 'bg-red-600' : 'bg-brand-600',
          !position.below && '-translate-y-full',
        ]"
        :style="{ top: `${position.top}px`, left: `${position.left}px` }"
        >{{ tooltip }}</span
      >
    </Teleport>
  </span>
</template>

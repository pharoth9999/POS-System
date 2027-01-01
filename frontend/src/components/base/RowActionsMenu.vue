<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'
import { useClickOutside } from '@/composables/useClickOutside'

/**
 * A ⋮ button holding one row's actions, for a phone card where a row of small icons is hard to
 * tap. The menu is teleported to <body>, so a scrolling list can't clip it; a click outside,
 * Escape or scrolling closes it.
 */
export interface RowAction {
  key: string
  /** Already translated. */
  label: string
  icon: IconName
  danger?: boolean
  disabled?: boolean
  /** A second line, e.g. why the action is off. */
  hint?: string
}

defineProps<{ name: string; actions: RowAction[] }>()
const emit = defineEmits<{ select: [key: string] }>()
const { t } = useI18n()

const id = useId()
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const menu = useTemplateRef<HTMLUListElement>('menu')
const open = ref(false)
const position = ref<Record<string, string>>({})

async function show() {
  const box = trigger.value?.getBoundingClientRect()
  if (!box) return
  // Below the button, or above it near the bottom of the screen.
  const up = window.innerHeight - box.bottom < 200
  position.value = {
    right: `${Math.max(8, window.innerWidth - box.right)}px`,
    ...(up ? { bottom: `${window.innerHeight - box.top + 4}px` } : { top: `${box.bottom + 4}px` }),
  }
  open.value = true
  await nextTick()
  menu.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
}

function close(returnFocus = false) {
  open.value = false
  if (returnFocus) trigger.value?.focus()
}

function choose(key: string) {
  close(true)
  emit('select', key)
}

useClickOutside(
  () => open.value,
  () => [trigger.value, menu.value],
  () => close(),
)

/** The menu doesn't follow its button, so it closes when the page moves (not its own list). */
function onReflow(event: Event) {
  if (!(event.target instanceof Node && menu.value?.contains(event.target))) close()
}

function listen(on: boolean) {
  const method = on ? 'addEventListener' : 'removeEventListener'
  window[method]('scroll', onReflow, true)
  window[method]('resize', onReflow)
}

watch(open, listen)
onBeforeUnmount(() => listen(false))
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-brand-50 hover:text-brand-600"
    aria-haspopup="menu"
    :aria-expanded="open"
    :aria-controls="open ? id : undefined"
    :aria-label="t('common.actionsFor', { name })"
    @click="open ? close() : show()"
  >
    <BaseIcon name="dots" class="size-5" />
  </button>
  <Teleport to="body">
    <ul
      v-if="open"
      :id="id"
      ref="menu"
      role="menu"
      class="fixed z-[60] min-w-48 max-w-64 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
      :style="position"
      @keydown.esc.stop="close(true)"
    >
      <li v-for="action in actions" :key="action.key" role="none">
        <button
          type="button"
          role="menuitem"
          class="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left text-sm disabled:opacity-50"
          :class="action.danger ? 'text-red-600 enabled:hover:bg-red-50' : 'text-slate-700 enabled:hover:bg-brand-50'"
          :data-action="action.key"
          :disabled="action.disabled"
          @click="choose(action.key)"
        >
          <BaseIcon :name="action.icon" class="size-4 shrink-0" />
          <span>
            {{ action.label }}
            <span v-if="action.hint" class="block text-xs">{{ action.hint }}</span>
          </span>
        </button>
      </li>
    </ul>
  </Teleport>
</template>

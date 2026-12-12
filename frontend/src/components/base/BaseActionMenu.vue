<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, useTemplateRef, watch } from 'vue'

import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * The "⋮" button for a table row's actions:
 *   <BaseActionMenu :label="t('catalog.actionsFor', { name })" :items="[{ key: 'edit', label: t('catalog.edit') }]"
 *     @select="(key) => …" />
 * Keyboard: Enter / Space / ↓ opens and focuses the first item, ↑ ↓ Home End move, Esc closes.
 */
export interface ActionMenuItem {
  key: string
  /** Already translated. */
  label: string
  tone?: 'default' | 'danger' | 'success'
  disabled?: boolean
  /** Shown as a tooltip, e.g. why the item is disabled. */
  title?: string
  /** A second, smaller line under the label, e.g. why it's disabled (tooltips don't show on
   * disabled buttons in every browser, so say it here too). Already translated. */
  hint?: string
}

const props = defineProps<{
  /** Already translated, e.g. "Actions for ភេសជ្ជៈ". */
  label: string
  items: ActionMenuItem[]
  disabled?: boolean
  /** Show a text button (like a secondary BaseButton, with a ▾) instead of the ⋮ icon, e.g. "Export". */
  text?: string
  /** Icon before `text`. */
  icon?: IconName
}>()
const emit = defineEmits<{ select: [key: string] }>()

const menuId = `${useId()}-menu`
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const menu = useTemplateRef<HTMLDivElement>('menu')
const open = ref(false)
const position = ref<Record<string, string>>({})

const TONES = {
  default: 'text-slate-700 hover:bg-slate-50 focus:bg-slate-100',
  danger: 'text-red-600 hover:bg-red-50 focus:bg-red-50',
  success: 'text-emerald-700 hover:bg-emerald-50 focus:bg-emerald-50',
}

function place() {
  const box = trigger.value?.getBoundingClientRect()
  if (!box) return
  const height = props.items.length * 44 + 12
  const up = window.innerHeight - box.bottom < height + 8 && box.top > height
  position.value = {
    right: `${Math.max(8, window.innerWidth - box.right)}px`,
    ...(up ? { bottom: `${window.innerHeight - box.top + 4}px` } : { top: `${box.bottom + 4}px` }),
  }
}

function itemButtons(): HTMLButtonElement[] {
  return [
    ...(menu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []),
  ]
}

async function show() {
  if (props.disabled) return
  place()
  open.value = true
  await nextTick()
  itemButtons()[0]?.focus()
}

function close(returnFocus = true) {
  if (!open.value) return
  open.value = false
  if (returnFocus) trigger.value?.focus()
}

function choose(item: ActionMenuItem) {
  if (item.disabled) return
  close(false)
  emit('select', item.key)
}

function onOutside(event: PointerEvent) {
  const target = event.target as Node
  if (!trigger.value?.contains(target) && !menu.value?.contains(target)) close(false)
}

/** The page moved under the menu: close it rather than leave it floating. */
function onReflow() {
  close(false)
}

function listen(on: boolean) {
  if (on) {
    document.addEventListener('pointerdown', onOutside, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)
  } else {
    document.removeEventListener('pointerdown', onOutside, true)
    window.removeEventListener('resize', onReflow)
    window.removeEventListener('scroll', onReflow, true)
  }
}
watch(open, listen)
onBeforeUnmount(() => listen(false))

function onTriggerKeydown(event: KeyboardEvent) {
  if (!open.value && ['ArrowDown', 'Enter', ' '].includes(event.key)) {
    event.preventDefault()
    void show()
  }
}

function onMenuKeydown(event: KeyboardEvent) {
  const buttons = itemButtons()
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const focus = (next: number) => buttons[(next + buttons.length) % buttons.length]?.focus()
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  } else if (event.key === 'Tab') close(false)
  else if (event.key === 'ArrowDown') {
    event.preventDefault()
    focus(index + 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    focus(index - 1)
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    focus(event.key === 'Home' ? 0 : buttons.length - 1)
  }
}
</script>

<template>
  <div class="inline-block">
    <button
      ref="trigger"
      type="button"
      class="rounded-lg focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
      :class="[
        text
          ? 'inline-flex min-h-11 items-center gap-2 bg-white px-4 font-medium text-slate-800 ring-1 ring-slate-300 ring-inset hover:bg-slate-50'
          : 'grid size-11 place-items-center text-slate-500 hover:bg-slate-100',
        open && (text ? 'bg-slate-50' : 'bg-slate-100'),
      ]"
      :aria-label="text ? undefined : label"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-controls="open ? menuId : undefined"
      :disabled="disabled"
      @click="open ? close() : show()"
      @keydown="onTriggerKeydown"
    >
      <template v-if="text">
        <BaseIcon v-if="icon" :name="icon" class="size-4" />
        {{ text }}
        <BaseIcon
          name="chevron-down"
          class="size-4 text-slate-500 transition-transform"
          :class="open && 'rotate-180'"
        />
      </template>
      <BaseIcon v-else name="option" class="size-5 text-ink" />
    </button>
    <Teleport to="body">
      <div
        v-if="open"
        :id="menuId"
        ref="menu"
        role="menu"
        :aria-label="label"
        class="fixed z-[60] min-w-44 rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg"
        :style="position"
        @keydown="onMenuKeydown"
      >
        <button
          v-for="item in items"
          :key="item.key"
          type="button"
          role="menuitem"
          class="flex min-h-11 w-full items-center px-4 text-left text-sm leading-relaxed outline-none disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white"
          :class="TONES[item.tone ?? 'default']"
          :disabled="item.disabled"
          :title="item.title"
          @click="choose(item)"
        >
          <span class="flex flex-col py-1">
            <span>{{ item.label }}</span>
            <span v-if="item.hint" class="text-xs text-slate-500">{{ item.hint }}</span>
          </span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

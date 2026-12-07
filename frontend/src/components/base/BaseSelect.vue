<script setup lang="ts">
import {
  computed,
  Fragment,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  useSlots,
  useTemplateRef,
  type VNode,
  watch,
} from 'vue'

import BaseIcon from '@/components/base/BaseIcon.vue'

/**
 * A select with a styled dropdown (a native <select> can't style its open list).
 * Use it like a select: <BaseSelect v-model="x" label="…"><option value="a">A</option></BaseSelect>.
 * The <option> children are read for their value, text and `disabled`; an option with
 * value "" that is disabled works as the placeholder. Keyboard: ↑ ↓ Home End to move,
 * Enter / Space to choose, Esc to close, or type a letter to jump.
 */
defineOptions({ inheritAttrs: false })

const model = defineModel<string>({ default: '' })
const props = defineProps<{
  label: string
  /** Keep the label for screen readers only, e.g. a filter in a toolbar. */
  hideLabel?: boolean
  error?: string | null
  required?: boolean
  disabled?: boolean
  /** Where the list opens. auto: below, or above when there's no room (default). */
  placement?: 'auto' | 'top' | 'bottom'
  /** sm: a compact box and list (36 px rows, small text), e.g. the page size in a table footer. */
  size?: 'md' | 'sm'
}>()
const slots = useSlots()

interface Option {
  value: string
  label: string
  disabled: boolean
}

const id = useId()
const listId = `${id}-list`
const errorId = `${id}-error`
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const list = useTemplateRef<HTMLUListElement>('list')
const open = ref(false)
const active = ref(-1)
const position = ref<Record<string, string>>({})

function text(children: unknown): string {
  if (typeof children === 'string') return children
  if (Array.isArray(children))
    return children.map((child) => text((child as VNode)?.children ?? child)).join('')
  return ''
}

function collect(nodes: VNode[]): Option[] {
  return nodes.flatMap((node) => {
    if (node.type === Fragment) return collect(node.children as VNode[])
    if (node.type !== 'option') return []
    const attrs = (node.props ?? {}) as { value?: unknown; disabled?: unknown }
    const label = text(node.children).trim()
    return [
      {
        value: attrs.value === undefined ? label : String(attrs.value),
        label,
        disabled: attrs.disabled !== undefined && attrs.disabled !== false,
      },
    ]
  })
}

/** Re-read on every render, so v-for options and translated labels stay current. */
const options = computed(() => collect(slots.default?.() ?? []))
const selected = computed(() => options.value.find((option) => option.value === model.value))
const isPlaceholder = computed(() => !selected.value || selected.value.disabled)

const SIZES = {
  md: { box: 'min-h-11 px-3 text-base', list: 'py-2', option: 'min-h-11 px-4 py-2 text-base' },
  sm: { box: 'min-h-9 px-2.5 text-sm', list: 'py-1', option: 'min-h-9 px-2.5 py-1 text-sm' },
}
const sizing = computed(() => SIZES[props.size ?? 'md'])

function place() {
  const box = trigger.value?.getBoundingClientRect()
  if (!box) return
  const below = window.innerHeight - box.bottom
  const up =
    props.placement === 'top' || (props.placement !== 'bottom' && below < 260 && box.top > below)
  // The list is exactly as wide as the box; keep it on screen near the edges.
  const left = Math.max(8, Math.min(box.left, window.innerWidth - box.width - 8))
  position.value = {
    left: `${left}px`,
    width: `${box.width}px`,
    ...(up ? { bottom: `${window.innerHeight - box.top + 6}px` } : { top: `${box.bottom + 6}px` }),
  }
}

function onOutside(event: PointerEvent) {
  const target = event.target as Node
  if (!trigger.value?.contains(target) && !list.value?.contains(target)) close(false)
}

function onReflow() {
  if (open.value) place()
}

function show() {
  if (props.disabled || open.value) return
  place()
  open.value = true
  // Start on the chosen option, or the first one that can be chosen (never the placeholder).
  const current = options.value.findIndex(
    (option) => option.value === model.value && !option.disabled,
  )
  active.value = current >= 0 ? current : options.value.findIndex((option) => !option.disabled)
  void nextTick(scrollToActive)
}

function close(returnFocus = true) {
  open.value = false
  if (returnFocus) trigger.value?.focus()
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

function choose(option: Option) {
  if (option.disabled) return
  model.value = option.value
  close()
}

function scrollToActive() {
  list.value
    ?.querySelector<HTMLElement>(`[data-index="${active.value}"]`)
    ?.scrollIntoView?.({ block: 'nearest' })
}

function move(step: 1 | -1, from = active.value) {
  const count = options.value.length
  for (let i = 1; i <= count; i++) {
    const next = (from + step * i + count) % count
    if (!options.value[next]?.disabled) {
      active.value = next
      void nextTick(scrollToActive)
      return
    }
  }
}

function onKeydown(event: KeyboardEvent) {
  const key = event.key
  if (!open.value) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
      event.preventDefault()
      show()
    }
    return
  }
  if (key === 'Escape' || key === 'Tab') {
    if (key === 'Escape') event.preventDefault()
    close(key === 'Escape')
  } else if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault()
    move(key === 'ArrowDown' ? 1 : -1)
  } else if (key === 'Home' || key === 'End') {
    event.preventDefault()
    move(key === 'Home' ? 1 : -1, key === 'Home' ? -1 : 0)
  } else if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    const option = options.value[active.value]
    if (option) choose(option)
  } else if (key.length === 1) {
    const start = active.value + 1
    const order = [...options.value.slice(start), ...options.value.slice(0, start)]
    const match = order.find(
      (option) => !option.disabled && option.label.toLowerCase().startsWith(key.toLowerCase()),
    )
    if (match) {
      active.value = options.value.indexOf(match)
      void nextTick(scrollToActive)
    }
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium text-slate-700" :class="hideLabel && 'sr-only'">{{
      label
    }}</label>
    <button
      :id="id"
      ref="trigger"
      type="button"
      v-bind="$attrs"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open && active >= 0 ? `${id}-option-${active}` : undefined"
      :aria-required="required || undefined"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? errorId : undefined"
      :disabled="disabled"
      class="flex w-full items-center justify-between gap-2 rounded-lg border bg-white text-left shadow-xs outline-none transition-colors focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100"
      :class="[
        sizing.box,
        error
          ? 'border-red-500 focus:border-red-500 focus:ring-red-200'
          : open
            ? 'border-brand-500 ring-2 ring-brand-100'
            : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100',
        isPlaceholder ? 'text-slate-400' : 'text-slate-900',
      ]"
      @click="open ? close() : show()"
      @keydown="onKeydown"
    >
      <span class="truncate">{{ selected?.label ?? '' }}</span>
      <BaseIcon
        name="chevron-down"
        class="size-5 shrink-0 text-slate-400 transition-transform"
        :class="open && 'rotate-180 text-brand-600'"
      />
    </button>
    <p v-if="error" :id="errorId" class="text-sm text-red-600">{{ error }}</p>

    <Teleport to="body">
      <ul
        v-if="open"
        :id="listId"
        ref="list"
        role="listbox"
        :aria-labelledby="id"
        class="fixed z-[60] max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg"
        :class="sizing.list"
        :style="position"
      >
        <li
          v-for="(option, index) in options"
          :id="`${id}-option-${index}`"
          :key="`${option.value}-${index}`"
          role="option"
          :data-index="index"
          :data-value="option.value"
          :aria-selected="option.value === model"
          :aria-disabled="option.disabled || undefined"
          class="flex items-center leading-relaxed"
          :class="[
            sizing.option,
            option.disabled
              ? 'cursor-default text-slate-400'
              : 'cursor-pointer text-slate-600 hover:bg-slate-50',
            index === active && !option.disabled && 'bg-slate-100',
            option.value === model && !option.disabled && 'font-semibold text-brand-700',
          ]"
          @mouseenter="!option.disabled && (active = index)"
          @click="choose(option)"
        >
          {{ option.label }}
        </li>
      </ul>
    </Teleport>
  </div>
</template>

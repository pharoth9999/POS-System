<script setup lang="ts">
import RequiredMark from '@/components/base/RequiredMark.vue'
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

import ArrowText from './ArrowText.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import type { IconName } from '@/components/base/icons'

/**
 * A select with a styled dropdown (a native <select> can't style its open list).
 * Use it like a select: <BaseSelect v-model="x" label="…"><option value="a">A</option></BaseSelect>.
 * The <option> children are read for their value, text and `disabled`; an option with
 * value "" that is disabled works as the placeholder (shown in the empty box, not in the list). Keyboard: ↑ ↓ Home End to move,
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
  /** Adds a "+ {addLabel}" row at the top of the list that emits `add` instead of choosing a value,
   * e.g. "Add category" to create one without leaving the form. Already translated. */
  addLabel?: string
  /** Show the placeholder in the normal text colour, not grey: for an action menu like "Export". */
  plainPlaceholder?: boolean
  /** An icon before the chosen text in the box, e.g. the calendar of the Dashboard's period filter. */
  icon?: IconName
}>()
const emit = defineEmits<{ add: [] }>()
const slots = useSlots()

interface Option {
  value: string
  label: string
  disabled: boolean
  /** The "+ Add …" row. */
  add?: boolean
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
/** The placeholder (disabled, value "") only shows in the empty box, never in the list. */
const isPlaceholderOption = (option: Option) => option.disabled && option.value === ''
/** What the list shows: the "+ Add …" row (if any), then the options without the placeholder. */
const items = computed<Option[]>(() => {
  const choices = options.value.filter((option) => !isPlaceholderOption(option))
  return props.addLabel
    ? [{ value: '', label: props.addLabel, disabled: false, add: true }, ...choices]
    : choices
})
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
  // Start on the chosen option, or the first one that can be chosen (never the placeholder
  // or the "+ Add …" row).
  const current = items.value.findIndex(
    (option) => option.value === model.value && !option.disabled && !option.add,
  )
  active.value =
    current >= 0 ? current : items.value.findIndex((option) => !option.disabled && !option.add)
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
  if (option.add) {
    close(false)
    emit('add')
    return
  }
  model.value = option.value
  close()
}

function scrollToActive() {
  list.value
    ?.querySelector<HTMLElement>(`[data-index="${active.value}"]`)
    ?.scrollIntoView?.({ block: 'nearest' })
}

function move(step: 1 | -1, from = active.value) {
  const count = items.value.length
  for (let i = 1; i <= count; i++) {
    const next = (from + step * i + count) % count
    if (!items.value[next]?.disabled) {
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
    const option = items.value[active.value]
    if (option) choose(option)
  } else if (key.length === 1) {
    const start = active.value + 1
    const order = [...items.value.slice(start), ...items.value.slice(0, start)]
    const match = order.find(
      (option) =>
        !option.disabled && !option.add && option.label.toLowerCase().startsWith(key.toLowerCase()),
    )
    if (match) {
      active.value = items.value.indexOf(match)
      void nextTick(scrollToActive)
    }
  }
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="text-sm font-medium text-slate-700" :class="hideLabel && 'sr-only'">
      {{ label }} <RequiredMark v-if="required" />
    </label>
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
            ? 'border-brand-600 ring-2 ring-brand-50'
            : 'border-slate-300 hover:border-brand-600 focus:border-brand-600 focus:ring-brand-50',
        isPlaceholder && !plainPlaceholder ? 'text-slate-400' : 'text-slate-900',
      ]"
      @click="open ? close() : show()"
      @keydown="onKeydown"
    >
      <span class="flex min-w-0 items-center gap-2">
        <BaseIcon v-if="icon" :name="icon" class="size-5 shrink-0 text-slate-700" />
        <span class="truncate"><ArrowText :text="selected?.label ?? ''" /></span>
      </span>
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
          v-for="(option, index) in items"
          :id="`${id}-option-${index}`"
          :key="`${option.add ? 'add' : option.value}-${index}`"
          role="option"
          :data-index="index"
          :data-value="option.add ? undefined : option.value"
          :data-add="option.add || undefined"
          :aria-selected="!option.add && option.value === model"
          :aria-disabled="option.disabled || undefined"
          class="flex items-center gap-2 leading-relaxed"
          :class="[
            sizing.option,
            option.add
              ? 'cursor-pointer border-b border-slate-100 font-medium text-brand-700 hover:bg-brand-50'
              : option.disabled
                ? 'cursor-default text-slate-400'
                : // One text colour per row: two (slate + brand) would let the CSS order pick.
                  option.value === model || index === active
                  ? 'cursor-pointer bg-brand-50 text-brand-600'
                  : 'cursor-pointer text-slate-600 hover:bg-brand-50 hover:text-brand-600',
            option.add && index === active && 'bg-brand-50',
            !option.add && option.value === model && !option.disabled && 'font-semibold',
          ]"
          @mouseenter="!option.disabled && (active = index)"
          @click="choose(option)"
        >
          <BaseIcon v-if="option.add" name="add" class="size-3.5 shrink-0" />
          <span><ArrowText :text="option.label" /></span>
        </li>
      </ul>
    </Teleport>
  </div>
</template>

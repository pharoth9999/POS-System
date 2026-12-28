<script setup lang="ts" generic="T extends string | number">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

/**
 * One wheel of an iPhone-style picker: the list scrolls and snaps, and the row in the middle
 * band is the chosen one. Scrolling, a click on a row, or ↑ / ↓ (Home / End) on the focused
 * wheel all choose. `loop` makes the wheel endless (… 30, 31, 1, 2 …): the items are drawn
 * several times and, once the wheel stops, it jumps back to the same row of the middle copy,
 * so you never reach an end. `items` must not be empty.
 */
const props = defineProps<{
  items: Array<{ value: T; label: string }>
  label: string
  loop?: boolean
}>()
const model = defineModel<T>({ required: true })

const ROW = 44 // px, a touch-sized row
const VISIBLE = 5 // rows on screen: 2 above and 2 below the chosen one
const COPIES = 7 // when looping: enough rows to fling a few turns before the wheel stops
const list = ref<HTMLElement | null>(null)
const uid = useId()
let settle: ReturnType<typeof setTimeout> | undefined
let release: ReturnType<typeof setTimeout> | undefined
let programmatic = false

const count = computed(() => props.items.length)
const copies = computed(() => (props.loop ? COPIES : 1))
const middle = computed(() => Math.floor(copies.value / 2) * count.value) // first row of the middle copy
const rows = computed(() =>
  Array.from({ length: copies.value }, (_, copy) =>
    props.items.map((item) => ({ ...item, key: `${copy}-${item.value}` })),
  ).flat(),
)

const indexOf = (value: T) =>
  Math.max(
    0,
    props.items.findIndex((item) => item.value === value),
  )
/** The row in the middle band (an index into `rows`). */
const position = ref(middle.value + indexOf(model.value))
const clampRow = (row: number) => Math.min(Math.max(row, 0), rows.value.length - 1)

function scrollToRow(row: number, smooth = false) {
  const el = list.value
  if (!el) return
  programmatic = true
  if (typeof el.scrollTo === 'function')
    el.scrollTo({ top: row * ROW, behavior: smooth ? 'smooth' : 'auto' })
  else el.scrollTop = row * ROW
  // A smooth scroll fires scroll events for a while; ignore them until it has settled.
  clearTimeout(release)
  release = setTimeout(
    () => {
      programmatic = false
      recentre()
    },
    smooth ? 350 : 50,
  )
}
/** Looping: move to the same item in the middle copy. The rows look the same, so it doesn't show. */
function recentre() {
  if (!props.loop) return
  const row = middle.value + (position.value % count.value)
  if (row === position.value) return
  position.value = row
  scrollToRow(row)
}
function choose(row: number, smooth = true) {
  position.value = clampRow(row)
  model.value = rows.value[position.value]!.value
  scrollToRow(position.value, smooth)
}
function onScroll() {
  if (programmatic) return
  clearTimeout(settle)
  // When the wheel stops (snap included), take the row in the middle band.
  settle = setTimeout(() => {
    const el = list.value
    if (!el) return
    position.value = clampRow(Math.round(el.scrollTop / ROW))
    const value = rows.value[position.value]!.value
    if (value !== model.value) model.value = value
    recentre()
  }, 120)
}
function onKeydown(event: KeyboardEvent) {
  const moves: Record<string, number> = {
    ArrowUp: position.value - 1,
    ArrowDown: position.value + 1,
    Home: middle.value,
    End: middle.value + count.value - 1,
  }
  if (!(event.key in moves)) return
  event.preventDefault()
  choose(moves[event.key]!)
}

onMounted(() => void nextTick(() => scrollToRow(position.value)))
// A new value from outside, or a shorter list (February), moves the wheel to it. After the
// DOM update ('post'), so the rows are there to scroll to.
watch(
  [model, count],
  ([, newCount], [, oldCount]) => {
    if (newCount === oldCount && rows.value[position.value]?.value === model.value) return
    position.value = middle.value + indexOf(model.value)
    scrollToRow(position.value, newCount === oldCount)
  },
  { flush: 'post' },
)
onBeforeUnmount(() => {
  clearTimeout(settle)
  clearTimeout(release)
})
</script>

<template>
  <div class="relative min-w-0 flex-1" :style="{ height: `${ROW * VISIBLE}px` }">
    <!-- The middle band marks the chosen row. -->
    <div
      class="pointer-events-none absolute inset-x-0 rounded-lg bg-brand-50"
      :style="{ top: `${ROW * 2}px`, height: `${ROW}px` }"
      aria-hidden="true"
    />
    <div
      ref="list"
      role="listbox"
      tabindex="0"
      :aria-label="label"
      :aria-activedescendant="`${uid}-${position}`"
      class="relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)] outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-inset [&::-webkit-scrollbar]:hidden"
      :style="{ paddingBlock: `${ROW * 2}px` }"
      @scroll.passive="onScroll"
      @keydown="onKeydown"
    >
      <div
        v-for="(item, index) in rows"
        :id="`${uid}-${index}`"
        :key="item.key"
        role="option"
        :aria-selected="index === position"
        class="flex snap-center items-center justify-center text-lg tabular-nums transition-colors select-none"
        :class="index === position ? 'font-semibold text-brand-600' : 'text-slate-400'"
        :style="{ height: `${ROW}px` }"
        @click="choose(index)"
      >
        {{ item.label }}
      </div>
    </div>
  </div>
</template>

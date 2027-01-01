<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useClickOutside } from '@/composables/useClickOutside'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseSkeleton from '@/components/base/BaseSkeleton.vue'
import SkeletonGroup from '@/components/base/SkeletonGroup.vue'
import { reportService, type SalesReportRow } from '@/services/reportService'
import { cambodiaToday, monthKey, revenueGeometry, smoothPath } from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'

/**
 * Dashboard "Sales overview": revenue (completed sales, GET /reports/sales) as a line over the
 * Dashboard's period (`from` … `to`, Cambodia days, inclusive). One day (Today, Yesterday, a
 * one-day custom range) is drawn by hour, up to the current hour for today; longer periods by day.
 */
const props = defineProps<{ from: string; to: string }>()

interface Point {
  period: string
  salesUsd: string
  salesCount: number
  future: boolean
}

const { t, locale } = useI18n()
const points = ref<Point[]>([])
const loading = ref(false)
const failed = ref(false)
const activeIndex = ref<number | null>(null)

const HEIGHT = 300
const TOP = 12
const BOTTOM = 266
const LEFT = 64
const chartWidth = ref(660)
// Room on the right for half of the last x label ("20 Dec").
const right = computed(() => chartWidth.value - 28)
const plotted = computed(() => points.value.filter((point) => !point.future))
const geometry = computed(() =>
  revenueGeometry(
    plotted.value.map((point) => point.salesUsd),
    TOP,
    BOTTOM,
  ),
)
const x = (index: number) =>
  LEFT + (points.value.length < 2 ? 0.5 : index / (points.value.length - 1)) * (right.value - LEFT)
const linePath = computed(() =>
  smoothPath(geometry.value.points.map((y, index) => [x(index), y] as [number, number])),
)

const day = (iso: string, offset: number) => {
  const date = new Date(`${iso}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}
const hourOf = (period: string) => period.slice(11, 16)

let request = 0
async function load() {
  const id = ++request
  loading.value = true
  failed.value = false
  activeIndex.value = null
  const { from, to } = props
  try {
    if (hourly.value) {
      const current = await reportService.sales({ from, to, groupBy: 'hour' })
      if (id !== request) return
      const byHour = new Map(current.rows.map((row) => [hourOf(row.period), row]))
      const isToday = from === cambodiaToday()
      const nowHour = Number(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Phnom_Penh',
          hour: '2-digit',
          hourCycle: 'h23',
        }).format(new Date()),
      )
      const lastHour = isToday ? nowHour : 23
      points.value = Array.from({ length: 24 }, (_, hour) => {
        const key = `${String(hour).padStart(2, '0')}:00`
        return toPoint(`${from}T${key}`, byHour.get(key), hour > lastHour)
      })
    } else {
      const days =
        (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
      const current = await reportService.sales({ from, to, groupBy: 'day' })
      if (id !== request) return
      const byDay = new Map(current.rows.map((row) => [row.period, row]))
      points.value = Array.from({ length: days }, (_, index) => {
        const period = day(from, index)
        return toPoint(period, byDay.get(period), false)
      })
    }
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}
function toPoint(period: string, row: SalesReportRow | undefined, future: boolean): Point {
  return { period, salesUsd: row?.salesUsd ?? '0.00', salesCount: row?.salesCount ?? 0, future }
}
const hourly = computed(() => props.from === props.to)
watch([() => props.from, () => props.to], load, { immediate: true })

const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
// Up to 7 days names the weekday (Mon … Sun); the tooltip still gives the full date. The names
// come from the locale files: Chrome has no Khmer Intl data and would print English ones.
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const weekday = (period: string) =>
  t(`dashboard.weekday.${WEEKDAYS[new Date(`${period}T00:00:00Z`).getUTCDay()]}`)
// Longer: "29 Dec" / "29 ធ្នូ" (month names from the locale files for the same reason).
const dayMonth = (period: string) =>
  `${Number(period.slice(8, 10))} ${t(`dashboard.month.${monthKey(period)}`)}`
const xLabel = (point: Point) =>
  hourly.value
    ? hourOf(point.period)
    : points.value.length <= 7
      ? weekday(point.period)
      : dayMonth(point.period)
// About 7 labels: every 3rd hour, every day up to a week, then every few days.
const showLabel = (index: number) => {
  const n = points.value.length
  const every = hourly.value ? 3 : n <= 7 ? 1 : Math.ceil((n - 1) / 6)
  // The last point always has one, so a regular label crowding it (21:00 beside 23:00) goes.
  return index === n - 1 || (index % every === 0 && (n - 1 - index) * 4 >= every * 3)
}
// Tooltip title: "12 November 2026" (+ " · 14:00" by hour).
const longDate = (period: string) =>
  `${Number(period.slice(8, 10))} ${t(`dashboard.monthLong.${monthKey(period)}`)} ${period.slice(0, 4)}`
const pointTitle = (point: Point) =>
  hourly.value ? `${longDate(point.period)} · ${hourOf(point.period)}` : longDate(point.period)
const axisAmount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US', trimZeroCents: true })
const description = (point: Point) =>
  `${pointTitle(point)} · ${t('dashboard.revenue')}: ${amount(point.salesUsd)} · ${t('dashboard.salesCount', point.salesCount)}`
const active = computed(() =>
  activeIndex.value === null ? null : (plotted.value[activeIndex.value] ?? null),
)

const plot = ref<HTMLElement | null>(null)
const tooltip = ref<HTMLElement | null>(null)
const tooltipStyle = ref({ left: '0px', top: '0px', visibility: 'hidden' as 'hidden' | 'visible' })
function resize() {
  if (plot.value) chartWidth.value = Math.max(320, Math.round(plot.value.clientWidth))
}
function placeTooltip() {
  const index = activeIndex.value
  const box = plot.value
  const tip = tooltip.value
  if (index === null || !box || !tip) return
  const scale = box.clientWidth / chartWidth.value
  const px = x(index) * scale
  const py = (geometry.value.points[index] ?? BOTTOM) * scale
  const gap = 10
  const left = px + gap + tip.offsetWidth <= box.clientWidth ? px + gap : px - gap - tip.offsetWidth
  const top = Math.max(0, py - tip.offsetHeight - gap)
  tooltipStyle.value = { left: `${Math.max(0, left)}px`, top: `${top}px`, visibility: 'visible' }
}
watch([activeIndex, chartWidth], async () => {
  tooltipStyle.value.visibility = 'hidden'
  await nextTick()
  placeTooltip()
})
let observer: ResizeObserver | undefined
useClickOutside(
  () => activeIndex.value !== null,
  () => [plot.value],
  () => (activeIndex.value = null),
)
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(resize)
  if (plot.value) observer.observe(plot.value)
  resize()
})
watch(plot, (element, previous) => {
  if (previous) observer?.unobserve(previous)
  if (element) observer?.observe(element)
  resize()
})
onBeforeUnmount(() => {
  observer?.disconnect()
})
const hitWidth = computed(() => (right.value - LEFT) / Math.max(1, points.value.length - 1))
</script>

<template>
  <div class="sales-overview flex flex-col gap-3">
    <h2 class="font-semibold text-xl text-slate-900">{{ t('dashboard.salesOverview') }}</h2>

    <SkeletonGroup v-if="loading && !points.length">
      <BaseSkeleton class="h-52" />
    </SkeletonGroup>
    <p v-else-if="failed" role="alert" class="text-sm text-red-700">
      {{ t('reports.loadFailed') }}
      <BaseButton variant="ghost" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </p>
    <template v-else>
      <div ref="plot" class="relative" role="region" :aria-label="t('dashboard.salesOverview')">
        <svg
          :viewBox="`0 0 ${chartWidth} ${HEIGHT}`"
          class="block h-auto w-full"
          role="group"
          :aria-label="t('dashboard.salesOverview')"
        >
          <g v-for="tick in geometry.ticks" :key="tick.value">
            <line
              :x1="LEFT"
              :x2="right"
              :y1="tick.y"
              :y2="tick.y"
              :stroke="tick.value === '0.00' ? 'var(--color-slate-400)' : 'var(--color-slate-300)'"
              :stroke-dasharray="tick.value === '0.00' ? undefined : '6 5'"
            />
            <text
              :x="LEFT - 8"
              :y="tick.y + 4"
              text-anchor="end"
              font-size="11"
              fill="var(--color-slate-500)"
            >
              {{ axisAmount(tick.value) }}
            </text>
          </g>
          <text
            v-for="(point, index) in points"
            v-show="showLabel(index)"
            :key="`label-${point.period}`"
            :x="x(index)"
            :y="HEIGHT - 6"
            text-anchor="middle"
            font-size="11"
            fill="var(--color-slate-500)"
          >
            {{ xLabel(point) }}
          </text>
          <line
            v-for="(point, index) in points"
            v-show="showLabel(index)"
            :key="`grid-${point.period}`"
            :x1="x(index)"
            :x2="x(index)"
            :y1="TOP"
            :y2="BOTTOM"
            stroke="var(--color-slate-300)"
            stroke-dasharray="6 5"
            pointer-events="none"
          />
          <line
            :x1="LEFT"
            :x2="LEFT"
            :y1="TOP"
            :y2="BOTTOM"
            stroke="var(--color-slate-400)"
            pointer-events="none"
          />
          <path
            v-if="plotted.length > 1"
            :d="linePath"
            fill="none"
            class="stroke-[color-mix(in_srgb,var(--color-brand-600)_55%,white)]"
            stroke-width="3"
            stroke-linecap="round"
            data-testid="overview-line"
          />
          <line
            v-if="activeIndex !== null"
            :x1="x(activeIndex)"
            :x2="x(activeIndex)"
            :y1="TOP"
            :y2="BOTTOM"
            stroke="var(--color-brand-300)"
            stroke-dasharray="4 4"
            pointer-events="none"
          />
          <g
            v-for="(point, index) in plotted"
            :key="point.period"
            tabindex="0"
            role="img"
            class="overview-point group outline-none"
            :aria-label="description(point)"
            :aria-describedby="activeIndex === index ? 'sales-overview-tooltip' : undefined"
            @pointerenter="activeIndex = index"
            @pointerleave="activeIndex = null"
            @click="activeIndex = index"
            @focus="activeIndex = index"
            @blur="activeIndex = null"
            @keydown.esc.stop="activeIndex = null"
          >
            <rect
              :x="x(index) - hitWidth / 2"
              :y="TOP"
              :width="hitWidth"
              :height="BOTTOM - TOP"
              fill="transparent"
              class="group-focus-visible:stroke-brand-600 group-focus-visible:[stroke-dasharray:3_3]"
            />
            <circle
              :cx="x(index)"
              :cy="geometry.points[index]"
              :r="activeIndex === index ? 6 : plotted.length <= 7 ? 4.5 : 3"
              data-testid="overview-dot"
              fill="white"
              stroke="var(--color-brand-600)"
              :stroke-width="plotted.length <= 7 || activeIndex === index ? 2.5 : 2"
              pointer-events="none"
            />
          </g>
        </svg>
        <div
          v-if="active"
          id="sales-overview-tooltip"
          ref="tooltip"
          role="tooltip"
          :style="tooltipStyle"
          class="pointer-events-none absolute z-10 rounded-xl bg-brand-800 px-4 py-3 text-white shadow-lg"
        >
          <p class="text-sm font-semibold whitespace-nowrap">{{ pointTitle(active) }}</p>
          <p class="mt-1 flex items-center gap-2 text-xs text-slate-300">
            <span class="h-3.5 w-1 rounded-full bg-brand-300" aria-hidden="true" /><span
              class="tabular-nums"
              >{{ amount(active.salesUsd) }}</span
            >
          </p>
        </div>
      </div>
    </template>
  </div>
</template>

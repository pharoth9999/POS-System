<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { reportService } from '@/services/reportService'
import { money, sumMoney, toMoneyString } from '@/utils/money'
import BaseButton from '@/components/base/BaseButton.vue'
import { performanceGeometry } from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'
import { formatDate } from '@/utils/formatDate'
const props = defineProps<{
  endDate?: string
  rows: Array<{ period: string; salesUsd: string; profitUsd: string }>
}>()
const { t, locale } = useI18n()
const selected = ref<7 | 30 | 12>(7)
const fetched = ref<typeof props.rows>([])
const emptyPeriods = ref(new Set<string>())
const loading = ref(false)
const failed = ref(false)
const previousSales = ref<string | null>(null)
const from = ref('')
const to = ref('')
const rows = computed(() => (props.endDate ? fetched.value : props.rows))
const geometry = computed(() => performanceGeometry(rows.value))
const plotContainer = ref<HTMLElement | null>(null)
const plotSvg = ref<SVGSVGElement | null>(null)
const tooltip = ref<HTMLElement | null>(null)
const tooltipPosition = ref({
  left: '0px',
  top: '0px',
  visibility: 'hidden' as 'hidden' | 'visible',
})
const chartWidth = ref(660)
const plotLeft = 80
const plotRight = computed(() => chartWidth.value - 12)
const step = computed(() => (plotRight.value - plotLeft) / Math.max(1, rows.value.length))
const center = (index: number) => plotLeft + (index + 0.5) * step.value
let observer: ResizeObserver | undefined
function resizeChart() {
  if (plotContainer.value)
    chartWidth.value = Math.max(280, Math.round(plotContainer.value.clientWidth))
  void nextTick(positionTooltip)
}
onMounted(() => {
  document.addEventListener('pointerdown', dismissOutside)
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(resizeChart)
  if (plotContainer.value) observer.observe(plotContainer.value)
  resizeChart()
})
watch(plotContainer, (element, previous) => {
  if (previous) observer?.unobserve(previous)
  if (element) observer?.observe(element)
  resizeChart()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('pointerdown', dismissOutside)
})
const salesTotal = computed(() => toMoneyString(sumMoney(rows.value.map((row) => row.salesUsd))))
const profitTotal = computed(() => toMoneyString(sumMoney(rows.value.map((row) => row.profitUsd))))
const change = computed(() =>
  previousSales.value && money(previousSales.value).gt(0)
    ? money(salesTotal.value)
        .minus(previousSales.value)
        .div(previousSales.value)
        .times(100)
        .toFixed(1)
    : null,
)
let request = 0
const iso = (date: Date) => date.toISOString().slice(0, 10)
const offset = (date: Date, days: number) => new Date(date.getTime() + days * 86400000)
async function load() {
  if (!props.endDate) return
  const id = ++request
  loading.value = true
  failed.value = false
  previousSales.value = null
  activeIndex.value = null
  emptyPeriods.value = new Set()
  const end = new Date(props.endDate + 'T00:00:00Z')
  const months = selected.value === 12
  // Twelve completed calendar months avoid comparing partial months.
  if (months) end.setUTCDate(0)
  const start = months
    ? new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11, 1))
    : offset(end, 1 - selected.value)
  const prevEnd = offset(start, -1)
  const prevStart = months
    ? new Date(Date.UTC(start.getUTCFullYear() - 1, start.getUTCMonth(), 1))
    : offset(start, -selected.value)
  from.value = iso(start)
  to.value = iso(end)
  const groupBy = months ? 'month' : 'day'
  try {
    const [report, previous] = await Promise.all([
      reportService.profit({ from: from.value, to: to.value, groupBy }),
      reportService.sales({ from: iso(prevStart), to: iso(prevEnd), groupBy }).catch(() => null),
    ])
    if (id !== request) return
    const byPeriod = new Map(report.rows.map((row) => [row.period, row]))
    fetched.value = Array.from({ length: months ? 12 : selected.value }, (_, index) => {
      const period = iso(
        months
          ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1))
          : offset(start, index),
      )
      if (!byPeriod.has(period)) emptyPeriods.value.add(period)
      return byPeriod.get(period) ?? { period, salesUsd: '0.00', profitUsd: '0.00' }
    })
    previousSales.value = previous
      ? toMoneyString(sumMoney(previous.rows.map((row) => row.salesUsd)))
      : null
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}
const activeIndex = ref<number | null>(null)
function dismissOutside(event: PointerEvent) {
  if (event.target instanceof Node && !plotContainer.value?.contains(event.target)) {
    activeIndex.value = null
  }
}
function pointerEnter(event: PointerEvent, index: number) {
  if (event.pointerType !== 'touch') activeIndex.value = index
}
function pointerLeave(event: PointerEvent) {
  if (event.pointerType !== 'touch') activeIndex.value = null
}
function positionTooltip() {
  const container = plotContainer.value
  const svg = plotSvg.value
  const tip = tooltip.value
  const index = activeIndex.value
  if (!container || !svg || !tip || index === null) return
  const bar = geometry.value.bars[index]
  if (!bar) return
  const bounds = container.getBoundingClientRect()
  const svgBounds = svg.getBoundingClientRect()
  const scale = Math.min(svgBounds.width / chartWidth.value, svgBounds.height / 205)
  const x =
    svgBounds.left -
    bounds.left +
    (svgBounds.width - chartWidth.value * scale) / 2 +
    center(index) * scale
  const y =
    svgBounds.top -
    bounds.top +
    (svgBounds.height - 205 * scale) / 2 +
    Math.min(bar.sales, bar.profit, geometry.value.zero) * scale
  const gap = 8
  const width = tip.offsetWidth
  const height = tip.offsetHeight
  const idealX = x + width + gap <= bounds.width ? x + gap : x - width - gap
  const idealY = y - height - gap >= 0 ? y - height - gap : y + gap
  tooltipPosition.value = {
    left: Math.max(0, Math.min(idealX, bounds.width - width)) + 'px',
    top: Math.max(0, Math.min(idealY, bounds.height - height)) + 'px',
    visibility: 'visible',
  }
}
watch([activeIndex, chartWidth, locale], async () => {
  tooltipPosition.value.visibility = 'hidden'
  await nextTick()
  positionTooltip()
})
watch([() => props.endDate, selected], load, { immediate: true })
const activeRow = computed(() =>
  activeIndex.value === null ? null : rows.value[activeIndex.value],
)
const dateLocale = computed(() => (locale.value === 'km' ? 'en-GB' : 'en-US'))
const day = (value: string) =>
  selected.value === 12
    ? value.slice(5, 7) + '/' + value.slice(2, 4)
    : formatDate(value, 'date', dateLocale.value).replace(/\/\d{4}$/, '')
const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
const description = (row: (typeof props.rows)[number]) =>
  `${formatDate(row.period, 'date', dateLocale.value)} · ${t('dashboard.sales')}: ${amount(row.salesUsd)} · ${t('dashboard.profit')}: ${amount(row.profitUsd)}`
</script>
<template>
  <div class="dashboard-chart-content relative">
    <header class="chart-header">
      <h2 class="min-w-0 font-semibold text-slate-900">{{ t('dashboard.performance') }}</h2>
      <div v-if="endDate" class="chart-periods" role="group" :aria-label="t('dashboard.date')">
        <BaseButton
          v-for="option in [7, 30, 12] as const"
          :key="option"
          variant="ghost"
          size="sm"
          class="chart-period"
          :aria-pressed="selected === option"
          @click="selected = option"
          >{{ t(`dashboard.chartPeriod.${option}`) }}</BaseButton
        >
      </div>
    </header>
    <div class="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
      <span v-if="endDate"
        >{{ formatDate(from, 'date', dateLocale) }} – {{ formatDate(to, 'date', dateLocale) }}</span
      >
      <span v-else-if="rows.length"
        >{{ formatDate(rows[0]!.period, 'date', dateLocale) }} –
        {{ formatDate(rows[rows.length - 1]!.period, 'date', dateLocale) }}</span
      >
      <slot name="reports" />
    </div>
    <p v-if="loading" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="failed" role="alert">
      {{ t('reports.loadFailed') }}
      <BaseButton variant="ghost" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </p>
    <template v-else>
      <div class="chart-summary">
        <div class="min-w-0">
          <p class="chart-label">
            <span class="size-2.5 shrink-0 rounded-sm bg-brand-600" />{{ t('dashboard.sales') }}
          </p>
          <strong class="chart-total text-slate-900">{{ amount(salesTotal) }}</strong>
          <span
            v-if="change !== null"
            class="chart-change"
            :class="change.startsWith('-') ? 'text-red-700' : 'text-green-700'"
            :title="t('dashboard.previousComparison')"
            >{{ change.startsWith('-') ? '' : '+' }}{{ change }}%</span
          >
        </div>
        <div class="min-w-0">
          <p class="chart-label">
            <span class="size-2.5 shrink-0 rounded-sm bg-emerald-600" />{{ t('dashboard.profit') }}
          </p>
          <strong class="chart-total text-emerald-700">{{ amount(profitTotal) }}</strong>
        </div>
      </div>
      <div
        ref="plotContainer"
        class="dashboard-chart-scroll"
        role="region"
        :aria-label="t('dashboard.performance')"
      >
        <svg
          ref="plotSvg"
          :viewBox="`0 0 ${chartWidth} 205`"
          class="dashboard-performance w-full"
          role="group"
          :aria-label="t('dashboard.performance')"
        >
          <g v-for="(tick, index) in geometry.ticks" :key="index">
            <line
              :x1="plotLeft"
              :x2="plotRight"
              :y1="15 + index * 75"
              :y2="15 + index * 75"
              stroke="var(--color-slate-200)"
              stroke-dasharray="3 4"
            />
            <text
              :x="plotLeft - 8"
              :y="19 + index * 75"
              text-anchor="end"
              font-size="12"
              fill="var(--color-slate-600)"
            >
              {{ amount(tick) }}
            </text>
          </g>
          <line
            :x1="plotLeft"
            :x2="plotRight"
            :y1="geometry.zero"
            :y2="geometry.zero"
            stroke="var(--color-slate-400)"
          />
          <g
            v-for="(row, index) in rows"
            :key="row.period"
            tabindex="0"
            class="dashboard-chart-day"
            role="img"
            :aria-label="description(row)"
            :aria-describedby="activeIndex === index ? 'dashboard-chart-tooltip' : undefined"
            @click="activeIndex = index"
            @pointerenter="pointerEnter($event, index)"
            @pointerleave="pointerLeave"
            @focus="activeIndex = index"
            @blur="activeIndex = null"
            @keydown.enter.prevent="activeIndex = index"
            @keydown.space.prevent="activeIndex = index"
            @keydown.esc.stop="activeIndex = null"
          >
            <rect
              :x="center(index) - step / 2"
              y="7"
              :width="step"
              height="190"
              :fill="activeIndex === index ? 'var(--color-brand-50)' : 'transparent'"
              fill-opacity="0.5"
              rx="4"
              class="dashboard-chart-hitbox"
            />
            <line
              v-if="activeIndex === index"
              :x1="center(index)"
              :x2="center(index)"
              y1="12"
              y2="165"
              stroke="var(--color-brand-300)"
              stroke-dasharray="4 4"
              stroke-width="1"
              pointer-events="none"
              class="dashboard-chart-guide"
            />
            <rect
              :x="center(index) - Math.min(19, step * 0.3)"
              :y="Math.min(geometry.zero, geometry.bars[index]!.sales)"
              :width="Math.min(38, step * 0.6)"
              :height="Math.abs(geometry.zero - geometry.bars[index]!.sales)"
              fill="var(--color-brand-600)"
              rx="4"
            />
            <text
              :x="center(index)"
              v-if="
                rows.length <= 7 ||
                (rows.length <= 12
                  ? index % 2 === 0 || index === rows.length - 1
                  : index % 5 === 0 || index === rows.length - 1)
              "
              y="193"
              text-anchor="middle"
              font-size="12"
              fill="var(--color-slate-600)"
            >
              {{ day(row.period) }}
            </text>
          </g>
          <polyline
            pointer-events="none"
            v-if="geometry.bars.length"
            :points="geometry.bars.map((bar, index) => center(index) + ',' + bar.profit).join(' ')"
            fill="none"
            stroke="#059669"
            stroke-width="2.5"
          />
          <circle
            v-for="(bar, index) in geometry.bars"
            :key="index"
            :cx="center(index)"
            :cy="bar.profit"
            :r="activeIndex === index ? 4.5 : 3.5"
            fill="#059669"
            stroke="white"
            stroke-width="1.2"
            pointer-events="none"
          />
        </svg>
        <div
          v-if="activeRow"
          ref="tooltip"
          :style="tooltipPosition"
          id="dashboard-chart-tooltip"
          role="tooltip"
          class="dashboard-chart-tooltip"
        >
          <p class="mb-1 font-medium">{{ formatDate(activeRow.period, 'date', dateLocale) }}</p>
          <p v-if="emptyPeriods.has(activeRow.period)" class="mb-1 text-xs text-slate-500">
            {{ t('dashboard.noSales') }}
          </p>
          <p class="flex justify-between gap-3">
            <span>{{ t('dashboard.sales') }}</span
            ><strong class="tabular-nums">{{ amount(activeRow.salesUsd) }}</strong>
          </p>
          <p class="mt-1 flex justify-between gap-3">
            <span>{{ t('dashboard.profit') }}</span
            ><strong class="tabular-nums">{{ amount(activeRow.profitUsd) }}</strong>
          </p>
        </div>
      </div>
      <details v-if="endDate" class="chart-notice">
        <summary class="text-xs font-medium text-amber-800">
          {{ t('dashboard.costWarningShort') }}
        </summary>
        <p class="mt-1 text-xs text-slate-600">{{ t('dashboard.costNotice') }}</p>
      </details>
    </template>
  </div>
</template>
<style scoped>
.dashboard-performance {
  display: block;
  max-height: 174px;
}
.chart-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.chart-periods {
  display: flex;
  flex-shrink: 0;
  gap: 2px;
  border: 1px solid var(--color-slate-200);
  padding: 2px;
  border-radius: 9px;
}
.chart-period {
  min-height: 44px;
  padding: 4px 8px;
  font-size: 12px;
}
.chart-period[aria-pressed='true'] {
  background: var(--color-brand-600);
  color: white;
}
.chart-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 2px 0 0;
}
.chart-label {
  display: flex;
  gap: 7px;
  align-items: center;
  font-size: 13px;
  color: var(--color-slate-600);
}
.chart-total {
  display: inline-block;
  font-size: clamp(22px, 2vw, 30px);
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.chart-change {
  margin-left: 6px;
  font-size: 12px;
  white-space: nowrap;
}
.chart-notice {
  padding-top: 2px;
}
.chart-notice summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.chart-notice summary::before {
  content: 'ⓘ';
  font-size: 16px;
}
.dashboard-chart-scroll {
  position: relative;
}
.dashboard-chart-day {
  outline: none;
}
.dashboard-chart-day:focus {
  outline: none;
}
.dashboard-chart-day:focus-visible .dashboard-chart-hitbox {
  stroke: var(--color-brand-600);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.dashboard-chart-tooltip {
  position: absolute;
  z-index: 5;
  max-width: calc(100% - 2px);
  padding: 8px 10px;
  border: 1px solid var(--color-slate-200);
  border-radius: 8px;
  background: #fff;
  color: var(--color-slate-900);
  box-shadow: 0 3px 12px #1720330d;
  font-size: 12px;
  line-height: 1.5;
  pointer-events: none;
}
@media (max-width: 639px) {
  .chart-header {
    flex-wrap: wrap;
  }
  .chart-period {
    padding-inline: 6px;
  }
  .chart-total {
    font-size: 23px;
  }
  .dashboard-chart-scroll {
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .dashboard-performance {
    max-height: 205px;
  }
}
</style>

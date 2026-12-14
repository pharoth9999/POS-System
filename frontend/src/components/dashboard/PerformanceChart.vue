<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { performanceGeometry } from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'
import { formatDate } from '@/utils/formatDate'
const props = defineProps<{
  rows: Array<{ period: string; salesUsd: string; profitUsd: string }>
}>()
const { t, locale } = useI18n()
const geometry = computed(() => performanceGeometry(props.rows))
const activeIndex = ref<number | null>(null)
const activeRow = computed(() =>
  activeIndex.value === null ? null : props.rows[activeIndex.value],
)
const dateLocale = computed(() => (locale.value === 'km' ? 'en-GB' : 'en-US'))
const day = (value: string) => formatDate(value, 'date', dateLocale.value).replace(/\/\d{4}$/, '')
const amount = (value: string) =>
  formatMoney(value, { locale: locale.value === 'km' ? 'km-KH' : 'en-US' })
const description = (row: (typeof props.rows)[number]) =>
  `${formatDate(row.period, 'date', dateLocale.value)} · ${t('dashboard.sales')}: ${amount(row.salesUsd)} · ${t('dashboard.profit')}: ${amount(row.profitUsd)}`
</script>
<template>
  <div class="dashboard-chart-content relative">
    <div
      class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px] text-slate-600"
    >
      <div class="flex items-center gap-5">
        <span class="flex items-center gap-2"
          ><span class="size-2.5 rounded-xs bg-blue-500" />{{ t('dashboard.sales') }}</span
        >
        <span class="flex items-center gap-2"
          ><span class="size-2.5 rounded-xs bg-emerald-300" />{{ t('dashboard.profit') }}</span
        >
      </div>
      <span v-if="rows.length" class="tabular-nums"
        >{{ t('dashboard.sevenDays') }} · {{ day(rows[0]!.period) }}–{{
          day(rows[rows.length - 1]!.period)
        }}</span
      >
    </div>
    <svg
      viewBox="0 0 660 205"
      class="dashboard-performance mt-3 min-h-44 w-full"
      role="group"
      :aria-label="t('dashboard.performance')"
    >
      <g v-for="(tick, index) in geometry.ticks" :key="index">
        <line
          x1="90"
          x2="650"
          :y1="15 + index * 75"
          :y2="15 + index * 75"
          stroke="#e2e8f0"
          stroke-dasharray="3 4"
        />
        <text x="80" :y="19 + index * 75" text-anchor="end" font-size="13" fill="#475569">
          {{ amount(tick) }}
        </text>
      </g>
      <line x1="90" x2="650" :y1="geometry.zero" :y2="geometry.zero" stroke="#94a3b8" />
      <g
        v-for="(row, index) in rows"
        :key="row.period"
        tabindex="0"
        class="dashboard-chart-day"
        role="img"
        :aria-label="description(row)"
        :aria-describedby="activeIndex === index ? 'dashboard-chart-tooltip' : undefined"
        @pointerenter="activeIndex = index"
        @pointerleave="activeIndex = null"
        @focus="activeIndex = index"
        @blur="activeIndex = null"
        @keydown.esc.stop="activeIndex = null"
      >
        <rect
          :x="100 + index * 77"
          y="7"
          width="58"
          height="190"
          fill="transparent"
          class="dashboard-chart-hitbox"
        />
        <rect
          :x="110 + index * 77"
          :y="Math.min(geometry.zero, geometry.bars[index]!.sales)"
          width="17"
          :height="Math.abs(geometry.zero - geometry.bars[index]!.sales)"
          fill="#3b82f6"
          rx="2"
        />
        <rect
          :x="131 + index * 77"
          :y="Math.min(geometry.zero, geometry.bars[index]!.profit)"
          width="17"
          :height="Math.abs(geometry.zero - geometry.bars[index]!.profit)"
          fill="#6ee7b7"
          rx="2"
        />
        <text :x="130 + index * 77" y="193" text-anchor="middle" font-size="13" fill="#475569">
          {{ day(row.period) }}
        </text>
      </g>
    </svg>
    <div
      v-if="activeRow"
      id="dashboard-chart-tooltip"
      role="tooltip"
      class="dashboard-chart-tooltip"
    >
      <p class="mb-2 font-medium">{{ formatDate(activeRow.period, 'date', dateLocale) }}</p>
      <p class="flex justify-between gap-6">
        <span>{{ t('dashboard.sales') }}</span
        ><strong class="tabular-nums">{{ amount(activeRow.salesUsd) }}</strong>
      </p>
      <p class="mt-1 flex justify-between gap-6">
        <span>{{ t('dashboard.profit') }}</span
        ><strong class="tabular-nums">{{ amount(activeRow.profitUsd) }}</strong>
      </p>
    </div>
  </div>
</template>
<style scoped>
.dashboard-performance {
  max-height: 215px;
}
.dashboard-chart-day:focus-visible {
  outline: none;
}
.dashboard-chart-day:focus-visible .dashboard-chart-hitbox {
  stroke: #2563eb;
  stroke-width: 1.5;
  stroke-dasharray: 3 3;
}
.dashboard-chart-tooltip {
  position: absolute;
  z-index: 5;
  top: 38px;
  right: 8px;
  max-width: calc(100% - 16px);
  padding: 12px 14px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: #fff;
  color: #172033;
  box-shadow: 0 3px 12px #1720330d;
  font-size: 13px;
  line-height: 1.65;
  pointer-events: none;
}
</style>

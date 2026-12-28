<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import WheelDatePicker from '@/components/base/WheelDatePicker.vue'
import PaymentMethodDonut from '@/components/dashboard/PaymentMethodDonut.vue'
import SalesOverviewChart from '@/components/dashboard/SalesOverviewChart.vue'
import TopProductsChart from '@/components/dashboard/TopProductsChart.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import { reportService, type Dashboard } from '@/services/reportService'
import {
  cambodiaToday,
  DASHBOARD_PERIODS as PERIODS,
  dashboardRange,
  monthKey,
  type DashboardPeriod,
} from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'
import { printPage } from '@/utils/print'

const { t, locale } = useI18n()
const saved = window.history.state?.dashboardSelection
// A choice saved before the list changed (e.g. the old "This month") falls back to Today.
const savedOk = (PERIODS as readonly string[]).includes(saved?.period)
const period = ref<DashboardPeriod>(savedOk ? saved.period : 'today')
const range = ref<{ from: string; to: string }>(savedOk ? saved.range : dashboardRange('today'))
onBeforeRouteLeave(() => {
  window.history.replaceState(
    {
      ...window.history.state,
      dashboardSelection: { period: period.value, range: { ...range.value } },
    },
    '',
  )
})
const data = ref<Dashboard | null>(null)
const loading = ref(true)
const failed = ref(false)

let requestId = 0
const regionalLocale = computed(() => (locale.value === 'km' ? 'km-KH' : 'en-US'))
/** A period date as "28 Dec 2026" / "28 ធ្នូ 2026". */
const shortDate = (iso: string) =>
  `${Number(iso.slice(8, 10))} ${t(`dashboard.month.${monthKey(iso)}`)} ${iso.slice(0, 4)}`
const amount = (value: string) => formatMoney(value, { locale: regionalLocale.value })
const invalidRange = computed(
  () => !range.value.from || !range.value.to || range.value.from > range.value.to,
)
const metrics = computed(() =>
  data.value
    ? [
        { key: 'sales', icon: 'banknote' as const, value: amount(data.value.salesUsd) },
        {
          key: 'profit',
          icon: 'dashboard' as const,
          value: amount(data.value.profitUsd),
          profit: true,
        },
        { key: 'expenditure', icon: 'banknote' as const, value: amount(data.value.expenditureUsd) },
        {
          key: 'transactions',
          icon: 'cart' as const,
          value: new Intl.NumberFormat(regionalLocale.value).format(data.value.salesCount),
        },
      ]
    : [],
)
/** Each summary card's colour: a tinted circle behind the icon, and the label and value in that colour. */
const METRIC_TONES = {
  blue: { circle: 'bg-blue-100 text-blue-600', text: 'text-blue-600' },
  green: { circle: 'bg-green-100 text-green-600', text: 'text-green-600' },
  red: { circle: 'bg-red-100 text-red-600', text: 'text-red-600' },
  purple: { circle: 'bg-purple-100 text-purple-600', text: 'text-purple-600' },
  cyan: { circle: 'bg-cyan-100 text-cyan-700', text: 'text-cyan-700' },
} as const
function metricTone(metric: { key: string; profit?: boolean }): keyof typeof METRIC_TONES {
  if (metric.profit) return data.value?.profitUsd.startsWith('-') ? 'red' : 'green'
  if (metric.key === 'transactions') return 'purple'
  if (metric.key === 'expenditure') return 'red'
  return 'blue'
}
async function load() {
  const current = ++requestId
  if (invalidRange.value) {
    loading.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    const result = await reportService.dashboard({ ...range.value, limit: 5 })
    if (current === requestId) data.value = result
  } catch {
    if (current === requestId) failed.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}
watch(period, (value) => {
  if (value !== 'custom') range.value = dashboardRange(value)
})
watch(
  range,
  () => {
    void load()
  },
  { deep: true },
)
onMounted(load)
</script>

<template>
  <section
    class="relative mx-auto h-page max-w-[1600px] space-y-4 overflow-y-auto rounded-xl bg-white p-3 text-sm leading-[1.65] text-slate-900 sm:p-5 print:max-w-none print:rounded-none print:p-0"
    :lang="locale"
  >
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="text-2xl leading-normal font-semibold tracking-tight md:text-[28px]">
          {{ t('dashboard.title') }}
        </h1>
        <p class="mt-1 text-sm text-slate-500">
          {{ shortDate(range.from)
          }}<template v-if="range.from !== range.to"> — {{ shortDate(range.to) }}</template>
        </p>
      </div>
      <div
        class="flex w-full flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end print:hidden"
      >
        <BaseButton
          variant="outline"
          data-testid="dashboard-print"
          :disabled="loading || failed || !data"
          @click="printPage"
        >
          <BaseIcon name="print" class="size-4" />
          {{ t('dashboard.printReport') }}
        </BaseButton>
        <BaseSelect
          v-model="period"
          :label="t('dashboard.filterPeriod')"
          hide-label
          icon="calendar"
          class="w-56 font-semibold"
          data-testid="period-filter"
        >
          <option v-for="option in PERIODS" :key="option" :value="option">
            {{ t(`dashboard.periods.${option}`) }}
          </option>
        </BaseSelect>
        <template v-if="period === 'custom'">
          <label class="flex items-center gap-2 text-sm text-slate-600"
            >{{ t('reports.from') }}
            <WheelDatePicker v-model="range.from" :label="t('reports.from')" :max="cambodiaToday()"
          /></label>
          <label class="flex items-center gap-2 text-sm text-slate-600"
            >{{ t('reports.to') }}
            <WheelDatePicker v-model="range.to" :label="t('reports.to')" :max="cambodiaToday()"
          /></label>
        </template>
      </div>
    </header>
    <p v-if="invalidRange" role="alert" class="text-sm text-red-600">
      {{ t('reports.invalidRange') }}
    </p>
    <div v-else-if="loading" role="status" class="space-y-4">
      <span class="sr-only">{{ t('common.loading') }}</span>
      <div class="h-28 animate-pulse rounded-lg bg-slate-200/60" />
      <div class="grid grid-cols-3 gap-4">
        <div class="col-span-2 h-52 animate-pulse rounded-lg bg-slate-200/60" />
        <div class="h-52 animate-pulse rounded-lg bg-slate-200/60" />
      </div>
    </div>
    <div v-else-if="failed" class="rounded-lg border border-red-200 bg-white p-5">
      <p role="alert" class="mb-2 text-sm text-red-600">{{ t('reports.loadFailed') }}</p>
      <BaseButton variant="secondary" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <template v-else-if="data">
      <div class="dashboard-financial">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4 min-[1200px]:gap-4">
          <article
            v-for="metric in metrics"
            :key="metric.key"
            class="dashboard-metric min-w-0 rounded-xl border border-slate-200 bg-white"
          >
            <div class="h-full p-3.5 sm:p-[18px] min-[1440px]:p-5">
              <span class="flex items-center gap-4">
                <span
                  class="grid size-16 shrink-0 place-items-center rounded-full"
                  :class="METRIC_TONES[metricTone(metric)].circle"
                  ><BaseIcon :name="metric.icon" class="size-6"
                /></span>
                <span class="min-w-0">
                  <span
                    class="block text-sm leading-normal font-medium"
                    :class="METRIC_TONES[metricTone(metric)].text"
                    >{{ t(`dashboard.${metric.key}`) }}</span
                  >
                  <span
                    class="mt-0.5 block text-xl leading-[1.3] font-bold [overflow-wrap:anywhere] tabular-nums sm:text-[clamp(22px,1.6vw,26px)]"
                    :class="METRIC_TONES[metricTone(metric)].text"
                    >{{ metric.value }}</span
                  >
                  <span
                    v-if="metric.profit && data.salesCount > 0"
                    class="mt-1 block text-xs text-slate-500"
                    >{{ t('dashboard.recordedProfit') }}</span
                  >
                </span>
              </span>
            </div>
          </article>
        </div>
      </div>
      <!-- Sales overview takes the whole row; payment methods and top sellers share the next. -->
      <div class="grid gap-4">
        <section class="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4">
          <SalesOverviewChart :from="range.from" :to="range.to" />
        </section>
        <!-- Payment methods and top sellers share the row below (stacked on small screens). -->
        <div class="grid gap-4 lg:grid-cols-2">
          <section
            class="dashboard-payment-methods min-w-0 rounded-xl border border-slate-200 bg-white p-4"
          >
            <PaymentMethodDonut
              :cash="data.cashUsd"
              :khqr="data.khqrUsd"
              :credit="data.newCreditUsd"
            />
          </section>
          <section
            class="dashboard-top-selling min-w-0 rounded-xl border border-slate-200 bg-white p-4"
          >
            <TopProductsChart :products="data.topProducts" />
          </section>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import PerformanceChart from '@/components/dashboard/PerformanceChart.vue'
import SaleDetailsModal from '@/components/dashboard/SaleDetailsModal.vue'
import StockStatusBadge from '@/components/products/StockStatusBadge.vue'
import { reportService, type Dashboard } from '@/services/reportService'
import { cambodiaToday, dashboardRange, type DashboardPeriod } from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity } from '@/utils/quantity'
import type { TableColumn } from '@/types'

const { t, locale } = useI18n()
const period = ref<DashboardPeriod>('today')
const range = ref(dashboardRange('today'))
const data = ref<Dashboard | null>(null)
const loading = ref(true)
const failed = ref(false)
const allOpen = ref(false)
const allData = ref<Dashboard | null>(null)
const allLoading = ref(false)
const allFailed = ref(false)
const page = ref(1)
const limit = ref(20)
const receiptId = ref<string | null>(null)
const paymentDetails = ref<HTMLDetailsElement | null>(null)
const paymentOpen = ref(false)
let requestId = 0
const regionalLocale = computed(() => (locale.value === 'km' ? 'km-KH' : 'en-US'))
const dateLocale = computed(() => (locale.value === 'km' ? 'en-GB' : 'en-US'))
const amount = (value: string) => formatMoney(value, { locale: regionalLocale.value })
const name = (item: { nameKm: string; nameEn: string | null }) =>
  locale.value === 'km' ? item.nameKm : item.nameEn || item.nameKm
const location = (item: { locationCode: string; locationName: string }) =>
  ['WH_A', 'WH_B', 'SHOP_C'].includes(item.locationCode)
    ? t(`dashboard.locations.${item.locationCode}`)
    : item.locationName
const invalidRange = computed(
  () => !range.value.from || !range.value.to || range.value.from > range.value.to,
)
const metrics = computed(() =>
  data.value
    ? [
        { key: 'sales', value: amount(data.value.salesUsd) },
        { key: 'profit', value: amount(data.value.profitUsd), profit: true },
        {
          key: 'transactions',
          value: new Intl.NumberFormat(regionalLocale.value).format(data.value.salesCount),
        },
        { key: 'collected', value: amount(data.value.collectedUsd) },
      ]
    : [],
)
const collections = computed(() =>
  data.value
    ? [
        { key: 'cashFromSales', value: data.value.cashUsd },
        { key: 'khqrReceived', value: data.value.khqrUsd },
        { key: 'salesPayments', value: data.value.salesPaymentsUsd },
        { key: 'repayments', value: data.value.debtRepaymentsUsd },
        { key: 'newCredit', value: data.value.newCreditUsd },
      ]
    : [],
)
const columns = computed<TableColumn<Dashboard['customers'][number]>[]>(() => [
  { key: 'createdAt', label: t('dashboard.time') },
  { key: 'receiptNo', label: t('dashboard.receipt') },
  { key: 'customerName', label: t('dashboard.customer') },
  { key: 'totalUsd', label: t('dashboard.total'), align: 'right' },
  { key: 'paymentMethods', label: t('dashboard.paymentMethod') },
])
const methods = (row: Dashboard['customers'][number]) =>
  [
    ...row.paymentMethods.map((method) => t(`dashboard.paymentMethods.${method}`)),
    ...(row.creditUsd !== '0.00' ? [t('dashboard.creditOnly')] : []),
  ].join(' + ') || t('dashboard.creditOnly')
async function load() {
  const current = ++requestId
  if (invalidRange.value) {
    loading.value = false
    return
  }
  paymentOpen.value = false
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
async function loadAll() {
  allLoading.value = true
  allFailed.value = false
  try {
    allData.value = await reportService.dashboard({
      ...range.value,
      page: page.value,
      limit: limit.value,
    })
  } catch {
    allFailed.value = true
  } finally {
    allLoading.value = false
  }
}
function changeLimit(value: number) {
  limit.value = value
  page.value = 1
}
function openMetric(key: string) {
  if (key === 'sales' || key === 'transactions') openAll()
  else if (key === 'collected' && paymentDetails.value) {
    paymentDetails.value.open = true
    paymentOpen.value = true
  }
}
function openAll() {
  page.value = 1
  allOpen.value = true
  void loadAll()
}
watch(period, (value) => {
  if (value !== 'custom') range.value = dashboardRange(value)
})
watch(
  range,
  () => {
    allOpen.value = false
    void load()
  },
  { deep: true },
)
watch([page, limit], () => {
  if (allOpen.value) void loadAll()
})
onMounted(load)
</script>

<template>
  <section class="dashboard mx-auto max-w-[1600px] space-y-5" :lang="locale">
    <header class="dashboard-header flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 class="dashboard-title font-semibold tracking-tight">{{ t('dashboard.title') }}</h1>
        <p class="mt-1 text-sm text-slate-500">
          {{ formatDate(range.from, 'date', dateLocale)
          }}<template v-if="range.from !== range.to">
            — {{ formatDate(range.to, 'date', dateLocale) }}</template
          >
        </p>
      </div>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <BaseSelect v-model="period" :label="t('dashboard.date')" hide-label class="w-44">
          <option
            v-for="option in ['today', 'yesterday', 'week', 'month', 'custom'] as const"
            :key="option"
            :value="option"
          >
            {{ t(`dashboard.periods.${option}`) }}
          </option>
        </BaseSelect>
        <template v-if="period === 'custom'">
          <label class="text-sm text-slate-600"
            >{{ t('reports.from')
            }}<input
              v-model="range.from"
              type="date"
              :max="cambodiaToday()"
              class="ml-2 min-h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm"
          /></label>
          <label class="text-sm text-slate-600"
            >{{ t('reports.to')
            }}<input
              v-model="range.to"
              type="date"
              :max="cambodiaToday()"
              class="ml-2 min-h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm"
          /></label>
        </template>
      </div>
    </header>
    <p v-if="invalidRange" role="alert" class="text-sm text-red-700">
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
      <p role="alert" class="mb-2 text-sm text-red-700">{{ t('reports.loadFailed') }}</p>
      <BaseButton variant="secondary" @click="load">{{ t('dashboard.retry') }}</BaseButton>
    </div>
    <template v-else-if="data">
      <div class="dashboard-financial">
        <div class="dashboard-metrics">
          <article v-for="metric in metrics" :key="metric.key" class="dashboard-metric">
            <component
              :is="metric.profit ? 'div' : BaseButton"
              :variant="metric.profit ? undefined : 'ghost'"
              class="dashboard-metric-trigger"
              :aria-label="
                metric.profit
                  ? undefined
                  : `${metric.key === 'collected' ? t('dashboard.paymentDetails') : t('dashboard.openMetric', { metric: t(`dashboard.${metric.key}`) })}: ${metric.value}`
              "
              :aria-haspopup="
                metric.key === 'sales' || metric.key === 'transactions' ? 'dialog' : undefined
              "
              :aria-controls="metric.key === 'collected' ? 'dashboard-payment-details' : undefined"
              :aria-expanded="metric.key === 'collected' ? paymentOpen : undefined"
              @click="openMetric(metric.key)"
            >
              <span class="dashboard-metric-label block">{{ t(`dashboard.${metric.key}`) }}</span>
              <span
                class="dashboard-metric-value block font-semibold tabular-nums"
                :class="
                  metric.profit
                    ? data.profitUsd.startsWith('-')
                      ? 'text-red-700'
                      : 'text-emerald-700'
                    : 'text-slate-900'
                "
                >{{ metric.value }}</span
              >
              <BaseIcon
                v-if="!metric.profit"
                name="chevron-right"
                class="dashboard-metric-arrow size-3"
              />
            </component>
          </article>
        </div>
      </div>
      <details
        id="dashboard-payment-details"
        ref="paymentDetails"
        class="dashboard-payment-details dashboard-panel"
        @toggle="paymentOpen = ($event.target as HTMLDetailsElement).open"
      >
        <summary class="dashboard-disclosure">
          <span>{{ t('dashboard.paymentDetails') }}</span>
          <BaseIcon name="chevron-down" class="dashboard-disclosure-icon size-4 text-slate-500" />
        </summary>
        <div class="dashboard-collections">
          <article v-for="item in collections" :key="item.key" class="dashboard-collection">
            <h2 class="text-sm text-slate-500">{{ t(`dashboard.${item.key}`) }}</h2>
            <p class="mt-2 text-xl font-semibold tabular-nums">{{ amount(item.value) }}</p>
          </article>
        </div>
      </details>
      <div class="dashboard-grid grid gap-5 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <section
          class="dashboard-panel dashboard-sales min-w-0 overflow-hidden"
          :class="{ 'is-empty': !data.customers.length }"
        >
          <header class="dashboard-panel-header">
            <h2 class="dashboard-section-title">{{ t('dashboard.recentSales') }}</h2>
            <BaseButton variant="ghost" size="sm" @click="openAll"
              >{{ t('dashboard.viewAll') }} →</BaseButton
            >
          </header>
          <BaseTable
            v-if="data.customers.length"
            :columns="columns"
            :rows="data.customers"
            row-key="id"
            flush
          >
            <template #cell-createdAt="{ value }"
              ><span class="whitespace-nowrap text-sm text-slate-600">{{
                formatDate(
                  String(value),
                  period === 'today' || period === 'yesterday' ? 'time' : 'datetime',
                  regionalLocale,
                )
              }}</span></template
            >
            <template #cell-receiptNo="{ row }"
              ><BaseButton
                variant="ghost"
                size="sm"
                class="!min-h-11 !px-0 !text-sm !text-blue-700"
                @click="receiptId = row.id"
                >{{ row.receiptNo }}</BaseButton
              ></template
            >
            <template #cell-customerName="{ value }"
              ><span class="text-sm" :title="String(value || t('dashboard.walkIn'))">{{
                value || t('dashboard.walkIn')
              }}</span></template
            >
            <template #cell-totalUsd="{ value }"
              ><span class="whitespace-nowrap text-sm font-semibold">{{
                amount(String(value))
              }}</span></template
            >
            <template #cell-paymentMethods="{ row }"
              ><span class="text-sm text-slate-600">{{ methods(row) }}</span></template
            >
            <template #empty>{{ t('dashboard.noSales') }}</template>
          </BaseTable>
          <p v-else class="dashboard-empty px-5 py-6 text-sm text-slate-500">
            {{ t('dashboard.noSales') }}
          </p>
        </section>
        <section class="dashboard-panel min-w-0">
          <header class="dashboard-panel-header">
            <h2 class="dashboard-section-title">{{ t('dashboard.debtTitle') }}</h2>
            <RouterLink :to="{ name: 'members' }" class="dashboard-link"
              >{{ t('dashboard.viewAllDebts') }} →</RouterLink
            >
          </header>
          <div
            class="dashboard-debt-total flex flex-wrap items-center justify-between gap-2 px-5 pt-4"
          >
            <span class="text-sm text-slate-600">{{ t('dashboard.balanceNow') }}</span
            ><strong
              class="text-2xl font-semibold tabular-nums"
              :class="data.debtUsd !== '0.00' ? 'text-amber-700' : 'text-slate-900'"
              >{{ amount(data.debtUsd) }}</strong
            >
          </div>
          <ul class="px-5 py-2">
            <li
              v-for="debtor in data.debtors.slice(0, 3)"
              :key="debtor.id"
              class="flex items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0"
            >
              <RouterLink
                :to="{ name: 'memberDetail', params: { id: debtor.id } }"
                class="truncate text-sm font-medium text-slate-700 hover:text-blue-700"
                :title="debtor.name"
                >{{ debtor.name }}</RouterLink
              ><span class="text-sm font-semibold tabular-nums">{{
                amount(debtor.balanceUsd)
              }}</span>
            </li>
          </ul>
          <p v-if="!data.debtors.length" class="px-4 pb-4 text-sm text-slate-500">
            {{ t('dashboard.noOutstandingDebt') }}
          </p>
        </section>
        <section class="dashboard-panel dashboard-chart min-w-0 p-5">
          <div class="mb-4 flex items-center justify-between gap-3">
            <h2 class="dashboard-section-title">{{ t('dashboard.performance') }}</h2>
            <RouterLink :to="{ name: 'reports' }" class="dashboard-link"
              >{{ t('dashboard.viewReports') }} →</RouterLink
            >
          </div>
          <PerformanceChart :rows="data.performance" />
        </section>
        <section class="dashboard-panel min-w-0">
          <header class="dashboard-panel-header">
            <h2 class="dashboard-section-title">{{ t('dashboard.stockAlerts') }}</h2>
            <RouterLink :to="{ name: 'stock' }" class="dashboard-link"
              >{{ t('dashboard.viewInventory') }} →</RouterLink
            >
          </header>
          <div class="dashboard-stock-counts flex gap-6 px-5 pt-4">
            <span class="dashboard-stock-count text-red-700"
              >{{ t('dashboard.outOfStock') }} <strong>{{ data.outOfStockCount }}</strong></span
            ><span class="dashboard-stock-count text-amber-700"
              >{{ t('dashboard.lowStockLabel') }} <strong>{{ data.lowOnlyCount }}</strong></span
            >
          </div>

          <ul class="px-5 py-2">
            <li
              v-for="item in data.lowStock.slice(0, 3)"
              :key="item.id"
              class="dashboard-stock-row flex items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0"
            >
              <div class="min-w-0">
                <p class="truncate text-sm text-slate-700" :title="name(item)">{{ name(item) }}</p>
                <p class="mt-0.5 text-sm text-slate-500">{{ location(item) }}</p>
              </div>
              <span
                class="whitespace-nowrap text-sm font-semibold tabular-nums"
                :class="item.status === 'OUT' ? 'text-red-700' : 'text-amber-700'"
                >{{ formatQuantity(item.quantity) }}</span
              ><span class="sr-only"><StockStatusBadge :status="item.status" /></span>
            </li>
          </ul>
          <p v-if="!data.lowStock.length" class="px-4 pb-4 text-sm text-slate-500">
            {{ t('dashboard.noStockAlerts') }}
          </p>
        </section>
      </div>
      <details class="dashboard-panel dashboard-top-products">
        <summary class="dashboard-disclosure">
          <span>{{ t('dashboard.topProducts') }}</span
          ><BaseIcon name="chevron-down" class="dashboard-disclosure-icon size-4 text-slate-500" />
        </summary>
        <div
          v-if="data.topProducts.length"
          class="grid gap-4 border-t border-slate-100 p-5 sm:grid-cols-2 xl:grid-cols-5"
        >
          <article
            v-for="(product, index) in data.topProducts"
            :key="product.id"
            class="flex min-w-0 gap-3"
          >
            <span class="text-sm font-medium text-slate-500">{{ index + 1 }}</span>
            <div class="min-w-0">
              <p class="truncate text-sm font-medium" :title="name(product)">{{ name(product) }}</p>
              <p class="mt-1 text-sm text-slate-600">
                {{ t('dashboard.quantitySold', { quantity: formatQuantity(product.quantity) }) }} ·
                <span class="font-semibold text-slate-700">{{ amount(product.salesUsd) }}</span>
              </p>
            </div>
          </article>
        </div>
        <p v-else class="px-5 pb-4 text-sm text-slate-500">{{ t('dashboard.noTopProducts') }}</p>
      </details>
    </template>
    <BaseModal v-model:open="allOpen" :title="t('dashboard.recentSales')" size="lg">
      <p v-if="allFailed" role="alert" class="mb-3 text-sm text-red-700">
        {{ t('reports.loadFailed') }}
        <BaseButton variant="ghost" @click="loadAll">{{ t('dashboard.retry') }}</BaseButton>
      </p>
      <BaseTable
        :columns="columns"
        :rows="allData?.customers ?? []"
        :loading="allLoading"
        row-key="id"
        flush
      >
        <template #cell-createdAt="{ value }">{{
          formatDate(String(value), 'datetime', regionalLocale)
        }}</template>
        <template #cell-receiptNo="{ row }"
          ><BaseButton variant="ghost" size="sm" @click="receiptId = row.id">{{
            row.receiptNo
          }}</BaseButton></template
        >
        <template #cell-customerName="{ value }">{{ value || t('dashboard.walkIn') }}</template>
        <template #cell-totalUsd="{ value }">{{ amount(String(value)) }}</template>
        <template #cell-paymentMethods="{ row }">{{ methods(row) }}</template>
      </BaseTable>
      <BasePagination
        :page="page"
        :limit="limit"
        :total="allData?.salesCount ?? 0"
        :total-pages="Math.ceil((allData?.salesCount ?? 0) / limit)"
        :disabled="allLoading"
        @update:page="page = $event"
        @update:limit="changeLimit"
      />
    </BaseModal>
    <SaleDetailsModal v-model:id="receiptId" />
  </section>
</template>

<style scoped>
.dashboard {
  font-size: 14px;
  line-height: 1.65;
  color: #172033;
  background: #f7f8fa;
}
.dashboard-title {
  font-size: 28px;
  line-height: 1.5;
}
.dashboard-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.dashboard-metric {
  min-width: 0;
  padding: 0;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
}

.dashboard-metric-label {
  min-height: 1.5em;
  font-size: 14px;
  font-weight: 500;
  color: #475569;
  line-height: 1.5;
}
.dashboard-metric-value {
  margin-top: 8px;
  font-size: clamp(28px, 1.8vw, 32px);
  line-height: 1.3;
  overflow-wrap: anywhere;
  letter-spacing: -0.025em;
}
.dashboard-collections {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 16px;
  padding: 16px 20px 20px;
  border-top: 1px solid #e5e7eb;
}
.dashboard-collection {
  min-width: 0;
}
.dashboard-collection:last-child {
  border: 0;
}
.dashboard-panel {
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
}
.dashboard-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 8px 20px;
  border-bottom: 1px solid #f1f5f9;
}
.dashboard-section-title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.6;
  color: #172033;
}
.dashboard-link {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  font-size: 14px;
  font-weight: 500;
  color: #1d4ed8;
}
.dashboard-link:hover {
  text-decoration: underline;
}
.dashboard-chart {
  display: flex;
  flex-direction: column;
}
.dashboard-stock-count {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 14px;
}
.dashboard-stock-count strong {
  font-size: 26px;
  font-weight: 600;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.dashboard-sales :deep(th),
.dashboard-sales :deep(td) {
  padding-left: 14px;
  padding-right: 14px;
  font-size: 14px;
}
.dashboard-sales :deep(th) {
  background: #f8fafc;
  color: #475569;
  font-weight: 500;
}
.dashboard-sales :deep(tbody td[colspan]) {
  padding: 28px 16px;
  color: #64748b;
}
.dashboard-sales :deep(tbody tr:hover) {
  background: #f8fafc;
}
.dashboard-stock-row {
  padding-top: 8px;
  padding-bottom: 8px;
}
.dashboard-stock-row > div > p {
  line-height: 1.5;
}
.dashboard-stock-row > div > p + p {
  font-size: 12.5px;
  color: #64748b;
}
.dashboard-stock-row > span:not(.sr-only) {
  font-size: 14px;
  font-weight: 600;
}
@media (max-width: 1439px) {
  .dashboard-metric-trigger {
    padding: 18px;
  }
  .dashboard-panel-header {
    padding: 12px 16px;
  }
  .dashboard-sales :deep(th),
  .dashboard-sales :deep(td) {
    padding-left: 10px;
    padding-right: 10px;
  }
  .dashboard-link {
    font-size: 13px;
  }
}
@media (max-width: 1199px) {
  .dashboard-metrics {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
}
@media (max-width: 767px) {
  .dashboard-title {
    font-size: 24px;
  }
  .dashboard-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .dashboard-collections {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 0;
  }
  .dashboard-collection:nth-child(2) {
    border-right: 0;
  }
}

.dashboard-disclosure {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  padding: 10px 20px;
  font-size: 14px;
  font-weight: 500;
  list-style: none;
  cursor: pointer;
}
.dashboard-disclosure::-webkit-details-marker {
  display: none;
}
.dashboard-disclosure:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
  border-radius: 8px;
}
details[open] > .dashboard-disclosure .dashboard-disclosure-icon {
  transform: rotate(180deg);
}
.dashboard-sales :deep(tbody td[colspan]) {
  padding: 20px 16px;
}
.dashboard :deep(.text-blue-700) {
  color: #2563eb;
}
.dashboard :deep(.text-emerald-700) {
  color: #15803d;
}
.dashboard :deep(.text-red-700) {
  color: #dc2626;
}
.dashboard :deep(.text-amber-700) {
  color: #b45309;
}
@media (max-width: 900px) {
  .dashboard-collections {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.dashboard-metric-trigger {
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  padding: 20px;
  border-radius: inherit;
  text-align: left;
  background: transparent;
}
button.dashboard-metric-trigger:hover {
  background: #f8faff;
}
button.dashboard-metric-trigger:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
}
.dashboard-metric-arrow {
  position: absolute;
  right: 18px;
  top: 24px;
  color: #94a3b8;
}
.dashboard-metric-trigger:hover .dashboard-metric-arrow {
  color: #2563eb;
}
.dashboard-metric-label {
  padding-right: 18px;
}
.dashboard-sales.is-empty {
  align-self: start;
}
.dashboard-empty {
  padding-top: 18px;
  padding-bottom: 18px;
}
@media (max-width: 1439px) {
  .dashboard-metric-trigger {
    padding: 18px;
  }
}
</style>

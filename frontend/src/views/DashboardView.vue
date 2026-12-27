<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/base/BaseButton.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import BaseModal from '@/components/base/BaseModal.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import PerformanceChart from '@/components/dashboard/PerformanceChart.vue'
import SaleDetailsModal from '@/components/dashboard/SaleDetailsModal.vue'
import StockAlertsModal from '@/components/dashboard/StockAlertsModal.vue'
import StockStatusBadge from '@/components/products/StockStatusBadge.vue'
import { saleService } from '@/services/saleService'
import { stockService } from '@/services/stockService'
import { locationService } from '@/services/locationService'
import { paymentBreakdown } from '@/utils/dashboard'
import { money } from '@/utils/money'
import type { StockReportRow } from '@/services/reportService'
import { reportService, type Dashboard } from '@/services/reportService'
import { cambodiaToday, dashboardRange, type DashboardPeriod } from '@/utils/dashboard'
import { formatMoney } from '@/utils/formatMoney'
import { formatDate } from '@/utils/formatDate'
import { formatQuantity, unitLabel } from '@/utils/quantity'
import type { TableColumn } from '@/types'

const { t, locale } = useI18n()
const router = useRouter()
const saved = window.history.state?.dashboardSelection
const period = ref<DashboardPeriod>(saved?.period ?? 'today')
const range = ref<{ from: string; to: string }>(saved?.range ?? dashboardRange('today'))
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
const allOpen = ref(false)
const allData = ref<Dashboard | null>(null)
const allLoading = ref(false)
const allFailed = ref(false)
const page = ref(1)
const limit = ref(20)
const receiptId = ref<string | null>(null)
const listMode = ref<'sales' | 'transactions'>('transactions')
const alertStatus = ref<'OUT' | 'LOW' | null>(null)
const paymentOpen = ref(false)
const paymentAmounts = ref<Record<string, ReturnType<typeof paymentBreakdown>>>({})
const debtorCount = ref<number | null>(null)
const stockProduct = ref<StockReportRow | null>(null)
const stockRows = ref<{ id: string; name: string; quantity: string; unit: string }[]>([])
const stockLoading = ref(false)
const stockFailed = ref(false)
let stockRequest = 0
async function showStock(item: StockReportRow) {
  const request = ++stockRequest
  stockProduct.value = item
  stockLoading.value = true
  stockFailed.value = false
  stockRows.value = []
  try {
    const locations = (await locationService.list()).filter(
      (location) => location.isActive && location.type !== 'TRANSIT',
    )
    const rows = await Promise.all(
      locations.map(async (loc) => {
        const levels = await stockService.allLevels(loc.id)
        const level = levels.find((itemLevel) => itemLevel.productId === item.productId)
        return {
          id: loc.id,
          name: loc.name,
          quantity: level?.available ?? '0',
          unit: unitLabel(level?.product.unit, locale.value),
        }
      }),
    )
    if (request === stockRequest) stockRows.value = rows
  } catch {
    if (request === stockRequest) stockFailed.value = true
  } finally {
    if (request === stockRequest) stockLoading.value = false
  }
}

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
        { key: 'sales', icon: 'cart' as const, value: amount(data.value.salesUsd) },
        {
          key: 'profit',
          icon: 'dashboard' as const,
          value: amount(data.value.profitUsd),
          profit: true,
        },
        {
          key: 'transactions',
          icon: 'history' as const,
          value: new Intl.NumberFormat(regionalLocale.value).format(data.value.salesCount),
        },
        { key: 'collected', icon: 'debt' as const, value: amount(data.value.collectedUsd) },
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
const recentMethods = (row: Dashboard['customers'][number]) =>
  paymentAmounts.value[row.id]
    ?.map((entry) => `${t(`dashboard.paymentMethods.${entry.method}`)} ${amount(entry.amount)}`)
    .join(' + ') || methods(row)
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
    if (current === requestId) {
      data.value = result
      paymentAmounts.value = {}
      void Promise.allSettled(
        result.customers.map(async (row) => {
          const detail = await saleService.get(row.id)
          if (current === requestId) paymentAmounts.value[row.id] = paymentBreakdown(detail)
        }),
      )
      debtorCount.value = null
      void Promise.resolve(reportService.debts({ ...range.value }))
        .then((report) => {
          if (current === requestId)
            debtorCount.value = report?.rows.filter((row) => money(row.balanceUsd).gt(0)).length
        })
        .catch(() => {})
    }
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
  if (key === 'profit') {
    void router.push({ name: 'reports', query: { tab: 'profit', ...range.value } })
  } else if (key === 'collected') {
    paymentOpen.value = !paymentOpen.value
  } else if (key === 'sales' || key === 'transactions') {
    openAll(key)
  }
}
function openAll(mode: 'sales' | 'transactions' = 'transactions') {
  listMode.value = mode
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
  <section class="dashboard mx-auto max-w-[1600px] space-y-4" :lang="locale">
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
      <div class="dashboard-date-filters flex flex-wrap items-center justify-end gap-2">
        <div
          class="hidden flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 md:flex"
          role="group"
          :aria-label="t('dashboard.date')"
        >
          <BaseButton
            v-for="option in ['today', 'yesterday', 'week', 'month', 'custom'] as const"
            :key="option"
            variant="ghost"
            size="sm"
            class="dashboard-period"
            :aria-pressed="period === option"
            @click="period = option"
            >{{ t(`dashboard.periods.${option}`) }}</BaseButton
          >
        </div>
        <div class="md:hidden">
          <BaseSelect v-model="period" :label="t('dashboard.date')" hide-label class="w-44">
            <option
              v-for="option in ['today', 'yesterday', 'week', 'month', 'custom'] as const"
              :key="option"
              :value="option"
            >
              {{ t(`dashboard.periods.${option}`) }}
            </option>
          </BaseSelect>
        </div>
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
            <BaseButton
              variant="ghost"
              class="dashboard-metric-trigger"
              :aria-label="
                metric.key === 'collected'
                  ? t('dashboard.paymentDetails')
                  : t('dashboard.openMetric', { metric: t(`dashboard.${metric.key}`) })
              "
              :aria-haspopup="
                metric.key === 'sales' || metric.key === 'transactions' ? 'dialog' : undefined
              "
              :aria-controls="metric.key === 'collected' ? 'dashboard-payment-details' : undefined"
              :aria-expanded="metric.key === 'collected' ? paymentOpen : undefined"
              @click="openMetric(metric.key)"
            >
              <span class="dashboard-metric-heading"
                ><span class="dashboard-icon" :data-metric="metric.key"
                  ><BaseIcon :name="metric.icon" class="size-4" /></span
                ><span class="dashboard-metric-label block">{{
                  t(`dashboard.${metric.key}`)
                }}</span></span
              >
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
              <span
                v-if="metric.profit && data.salesCount > 0"
                class="block text-xs text-slate-500 mt-1"
                >{{ t('dashboard.recordedProfit') }}</span
              >
              <BaseIcon name="chevron-right" class="dashboard-metric-arrow size-3" />
            </BaseButton>
          </article>
        </div>
      </div>
      <section
        v-if="paymentOpen"
        id="dashboard-payment-details"
        class="dashboard-panel dashboard-payment-details"
        :aria-label="t('dashboard.paymentDetails')"
      >
        <div class="dashboard-collections">
          <article v-for="item in collections" :key="item.key" class="dashboard-collection">
            <h2 class="text-sm text-slate-500">{{ t(`dashboard.${item.key}`) }}</h2>
            <p class="mt-2 text-xl font-semibold tabular-nums">{{ amount(item.value) }}</p>
          </article>
        </div>
      </section>
      <div class="dashboard-grid grid gap-4 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <section class="dashboard-panel dashboard-chart min-w-0 p-4">
          <PerformanceChart :rows="data.performance" :end-date="range.to">
            <template #reports>
              <RouterLink :to="{ name: 'reports', query: { ...range } }" class="dashboard-link"
                >{{ t('dashboard.viewReports') }} →</RouterLink
              >
            </template>
          </PerformanceChart>
        </section>
        <section class="dashboard-panel min-w-0">
          <header class="dashboard-panel-header">
            <h2 class="dashboard-section-title">{{ t('dashboard.debtTitle') }}</h2>
            <RouterLink
              :to="{ name: 'reports', query: { tab: 'debts', ...range } }"
              class="dashboard-link"
              >{{ t('dashboard.viewAll') }} →</RouterLink
            >
          </header>
          <div class="dashboard-debt-total mx-5 mt-4 flex flex-col gap-1">
            <span class="text-sm text-slate-600">{{ t('dashboard.balanceNow') }}</span
            ><strong
              class="text-2xl font-semibold tabular-nums"
              :class="data.debtUsd !== '0.00' ? 'text-amber-700' : 'text-slate-900'"
              >{{ amount(data.debtUsd) }}</strong
            >
          </div>
          <p v-if="debtorCount !== null" class="px-5 pt-2 text-sm text-slate-500">
            {{ t('dashboard.debtorCount', { count: debtorCount }) }}
          </p>
          <ul class="px-5 py-2">
            <li
              v-for="debtor in data.debtors.slice(0, 3)"
              :key="debtor.id"
              class="flex items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0"
            >
              <RouterLink
                :to="{ name: 'memberDetail', params: { id: debtor.id } }"
                class="truncate text-sm font-medium text-slate-700 hover:text-brand-700"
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
        <div class="min-w-0 space-y-3">
          <section
            class="dashboard-panel dashboard-sales min-w-0 overflow-hidden"
            :class="{ 'is-empty': !data.customers.length }"
          >
            <header class="dashboard-panel-header">
              <h2 class="dashboard-section-title">{{ t('dashboard.recentSales') }}</h2>
              <BaseButton variant="ghost" size="sm" @click="openAll()"
                >{{ t('dashboard.viewAll') }} →</BaseButton
              >
            </header>
            <div v-if="data.customers.length" class="divide-y divide-slate-100">
              <BaseButton
                v-for="row in data.customers"
                :key="row.id"
                variant="ghost"
                class="w-full !rounded-none !justify-start !text-left !px-4 !py-3"
                @click="receiptId = row.id"
              >
                <span
                  class="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto_minmax(0,1.2fr)]"
                >
                  <span class="font-medium break-words">{{
                    row.customerName || t('dashboard.walkIn')
                  }}</span>
                  <span class="text-right font-semibold sm:order-3">{{
                    amount(row.totalUsd)
                  }}</span>
                  <span class="text-xs text-slate-500 sm:order-2">{{
                    formatDate(row.createdAt, 'datetime', dateLocale)
                  }}</span>
                  <span
                    class="text-right text-sm font-normal break-words sm:order-4 sm:text-left"
                    >{{ recentMethods(row) }}</span
                  >
                </span>
              </BaseButton>
            </div>
            <p v-else class="dashboard-empty px-5 py-6 text-sm text-slate-500">
              {{ t('dashboard.noSales') }}
            </p>
          </section>
        </div>
        <section class="dashboard-panel min-w-0">
          <header class="dashboard-panel-header">
            <h2 class="dashboard-section-title">{{ t('dashboard.stockAlerts') }}</h2>
            <RouterLink :to="{ name: 'stock' }" class="dashboard-link"
              >{{ t('dashboard.viewInventory') }} →</RouterLink
            >
          </header>
          <div class="dashboard-stock-counts flex flex-wrap gap-2 px-4 pt-3">
            <BaseButton
              variant="ghost"
              size="sm"
              class="dashboard-stock-count bg-red-50 text-red-700 hover:bg-red-100"
              aria-haspopup="dialog"
              @click="alertStatus = 'OUT'"
              >{{ t('dashboard.outOfStock') }}
              <strong>{{ data.outOfStockCount }}</strong></BaseButton
            >
            <BaseButton
              variant="ghost"
              size="sm"
              class="dashboard-stock-count bg-orange-50 text-orange-800 hover:bg-orange-100"
              aria-haspopup="dialog"
              @click="alertStatus = 'LOW'"
              >{{ t('dashboard.lowStockLabel') }}
              <strong>{{ data.lowOnlyCount }}</strong></BaseButton
            >
          </div>
          <ul class="px-5 py-2">
            <li
              v-for="item in data.lowStock.slice(0, 3)"
              :key="item.id"
              class="dashboard-stock-row flex items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-0"
            >
              <div class="min-w-0">
                <BaseButton
                  variant="ghost"
                  size="sm"
                  class="!px-0 !text-left"
                  @click="showStock(item)"
                  >{{ name(item) }}</BaseButton
                >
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
    </template>
    <BaseModal
      v-model:open="allOpen"
      :title="t(listMode === 'sales' ? 'dashboard.sales' : 'dashboard.transactions')"
      size="lg"
    >
      <p class="mb-3 text-sm text-slate-600">
        {{ formatDate(range.from, 'date', dateLocale) }} —
        {{ formatDate(range.to, 'date', dateLocale) }}
      </p>
      <dl v-if="listMode === 'sales' && data" class="mb-4 grid gap-2 sm:grid-cols-3">
        <div
          v-for="entry in collections.filter((item) =>
            ['cashFromSales', 'khqrReceived', 'newCredit'].includes(item.key),
          )"
          :key="entry.key"
          class="rounded-lg bg-slate-50 p-3"
        >
          <dt class="text-sm text-slate-600">{{ t(`dashboard.${entry.key}`) }}</dt>
          <dd class="font-semibold">{{ amount(entry.value) }}</dd>
        </div>
      </dl>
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
          formatDate(String(value), 'datetime', dateLocale)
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
    <StockAlertsModal :status="alertStatus" @close="alertStatus = null" />
    <BaseModal
      :open="!!stockProduct"
      :title="stockProduct ? name(stockProduct) : ''"
      @update:open="stockProduct = null"
    >
      <p class="mb-3 text-sm">{{ t('dashboard.availableByLocation') }}</p>
      <p v-if="stockLoading">{{ t('common.loading') }}</p>
      <p v-else-if="stockFailed" role="alert">{{ t('reports.loadFailed') }}</p>
      <ul v-else class="divide-y divide-slate-100">
        <li v-for="row in stockRows" :key="row.id" class="flex justify-between py-3">
          <span>{{ row.name }}</span
          ><strong>{{ formatQuantity(row.quantity) }} {{ row.unit }}</strong>
        </li>
      </ul>
      <template #footer
        ><RouterLink :to="{ name: 'stock' }" class="dashboard-link">{{
          t('dashboard.viewInventory')
        }}</RouterLink
        ><RouterLink
          v-if="
            stockRows.some(
              (row) => row.id !== stockProduct?.locationId && money(row.quantity).gt(0),
            )
          "
          :to="{ name: 'transferNew' }"
          class="dashboard-link"
          >{{ t('nav.transfers') }}</RouterLink
        ></template
      >
    </BaseModal>
    <SaleDetailsModal v-model:id="receiptId" />
  </section>
</template>

<style scoped>
.dashboard {
  font-size: 14px;
  line-height: 1.65;
  color: var(--color-slate-900);
  background: var(--color-slate-50);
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
  border: 1px solid var(--color-slate-200);
  border-radius: 12px;
  background: #fff;
}

.dashboard-metric-label {
  min-height: 1.5em;
  font-size: 14px;
  font-weight: 500;
  color: var(--color-slate-600);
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
  border-top: 1px solid var(--color-slate-200);
}
.dashboard-collection {
  min-width: 0;
}
.dashboard-collection:last-child {
  border: 0;
}
.dashboard-panel {
  border: 1px solid var(--color-slate-200);
  border-radius: 12px;
  background: #fff;
}
.dashboard-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 8px 20px;
  border-bottom: 1px solid var(--color-slate-100);
}
.dashboard-section-title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--color-slate-900);
}
.dashboard-link {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  min-height: 40px;
  font-size: 14px;
  font-weight: 500;
  color: var(--color-brand-700);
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
  align-items: center;
  min-height: 44px;
  border-radius: 999px;
  gap: 10px;
  font-size: 14px;
}
.dashboard-stock-count strong {
  font-size: 16px;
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
  background: var(--color-slate-50);
  color: var(--color-slate-600);
  font-weight: 500;
}
.dashboard-sales :deep(tbody td[colspan]) {
  padding: 28px 16px;
  color: var(--color-slate-500);
}
.dashboard-sales :deep(tbody tr:hover) {
  background: var(--color-slate-50);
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
  color: var(--color-slate-500);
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
    padding: 6px 16px;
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
  outline: 2px solid var(--color-brand-600);
  outline-offset: 3px;
  border-radius: 8px;
}
details[open] > .dashboard-disclosure .dashboard-disclosure-icon {
  transform: rotate(180deg);
}
.dashboard-sales :deep(tbody td[colspan]) {
  padding: 20px 16px;
}
.dashboard :deep(.text-brand-700) {
  color: var(--color-brand-600);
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
  background: var(--color-brand-50);
}
button.dashboard-metric-trigger:focus-visible {
  outline: 2px solid var(--color-brand-600);
  outline-offset: 3px;
}
.dashboard-metric-arrow {
  position: absolute;
  right: 18px;
  top: 24px;
  color: var(--color-slate-400);
}
.dashboard-metric-trigger:hover .dashboard-metric-arrow {
  color: var(--color-brand-600);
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
@media (max-width: 639px) {
  .dashboard-date-filters {
    width: 100%;
    justify-content: flex-start;
  }
  .dashboard-date-filters label {
    display: flex;
    flex: 1 1 130px;
    min-width: 0;
    flex-direction: column;
    gap: 4px;
  }
  .dashboard-date-filters input {
    width: 100%;
    min-width: 0;
    margin-left: 0;
  }
  .dashboard-metric-trigger {
    padding: 14px;
  }
  .dashboard-metric-label {
    min-height: 3em;
  }
  .dashboard-metric-value {
    font-size: 26px;
  }
  .dashboard-panel-header {
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .dashboard-stock-counts {
    flex-wrap: wrap;
    gap: 8px 20px;
  }
  .dashboard-collections {
    gap: 20px 16px;
  }
  .dashboard-collection p {
    overflow-wrap: anywhere;
  }
}
.dashboard-metric-heading {
  display: flex;
  align-items: center;
  gap: 9px;
}
.dashboard-icon {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: var(--color-brand-50);
  color: var(--color-brand-600);
}
.dashboard-icon[data-metric='profit'] {
  background: #ecfdf5;
  color: #15803d;
}
.dashboard-icon[data-metric='transactions'] {
  background: #f5f3ff;
  color: #6d28d9;
}
.dashboard-icon[data-metric='collected'] {
  background: #ecfeff;
  color: #0e7490;
}
.dashboard-period {
  min-height: 44px;
}
.dashboard-period[aria-pressed='true'] {
  background: var(--color-brand-600);
  color: white;
}
.dashboard-metric-value {
  margin-top: 12px;
}
.dashboard-debt-total strong {
  font-size: 30px;
}
@media (max-width: 639px) {
  .dashboard-metric-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 6px;
  }
}
</style>

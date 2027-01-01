<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import MetricCard from '@/components/base/MetricCard.vue'
import WheelDatePicker from '@/components/base/WheelDatePicker.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseIconButton from '@/components/base/BaseIconButton.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import ReceiptPrint from '@/components/receipt/ReceiptPrint.vue'
import SaleDetailsModal from '@/components/dashboard/SaleDetailsModal.vue'
import SaleStatusBadge from '@/components/dashboard/SaleStatusBadge.vue'
import { printReceipt } from '@/utils/print'
import { saleReceipt } from '@/utils/saleReceipt'
import { saleStatus } from '@/utils/saleStatus'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { saleService } from '@/services/saleService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Receipt, SaleSummary, SalesQuery, TableColumn, SalesTotals } from '@/types'
import {
  cambodiaToday,
  DASHBOARD_PERIODS,
  dashboardRange,
  type DashboardPeriod,
} from '@/utils/dashboard'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'

/**
 * Sales history (cashier → Sales history): every sale, newest first, paged by the backend
 * (GET /sales). Search is an exact receipt number; the date is a Cambodia calendar day.
 * A row opens its receipt in `SaleDetailsModal` (GET /sales/:id). Read-only.
 */
type Row = SaleSummary & { customer?: never; actions?: never }

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })
const rows = ref<Row[]>([])
const search = ref('')
const PERIODS = ['all', ...DASHBOARD_PERIODS] as const
type Period = (typeof PERIODS)[number]
/** The page opens on today's sales; "All dates" shows the rest. */
const period = ref<Period>('today')
const range = ref(dashboardRange('today'))
const invalidRange = computed(
  () =>
    period.value === 'custom' &&
    (!range.value.from || !range.value.to || range.value.from > range.value.to),
)
const loading = ref(false)
const receiptId = ref<string | null>(null)
/** The receipt being printed from a row's print icon. */
const printing = ref<Receipt | null>(null)
let request = 0

const query = computed<SalesQuery>(() => ({
  ...pager.query.value,
  ...(period.value === 'all' ? {} : { from: range.value.from, to: range.value.to }),
}))
const filtered = computed(() => Boolean(search.value.trim() || period.value !== 'all'))
const emptyText = computed(() => {
  if (!search.value.trim() && period.value === 'today') return t('salesHistory.emptyToday')
  return t(filtered.value ? 'salesHistory.emptyFiltered' : 'salesHistory.empty')
})
const periodLabel = (option: Period) =>
  option === 'all' ? t('salesHistory.clearDate') : t(`dashboard.periods.${option}`)

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'receiptNo', label: t('members.receiptNo'), class: 'whitespace-nowrap' },
  { key: 'createdAt', label: t('salesHistory.date'), class: 'whitespace-nowrap' },
  { key: 'customer', label: t('salesHistory.customer') },
  { key: 'cashierName', label: t('receipt.cashier') },
  { key: 'total', label: t('members.saleTotal'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'paidAmount', label: t('members.paidAmount'), align: 'right', class: 'whitespace-nowrap' },
  {
    key: 'creditAmount',
    label: t('members.creditAmount'),
    align: 'right',
    class: 'whitespace-nowrap',
  },
  { key: 'status', label: t('salesHistory.detail.status') },
  { key: 'actions', label: t('salesHistory.actions'), align: 'right' },
])

const amount = (value: string) => formatMoney(value, { locale: settings.intlLocale })
const dateTime = (value: string) => formatDate(value, 'datetime', settings.intlLocale)

const totals = ref<SalesTotals | null>(null)
let totalsRequest = 0
/** The summary cards cover every page of the filtered list, so paging doesn't reload them. */
const filters = computed(() => {
  // JSON leaves out undefined keys, so this drops the pagination.
  return JSON.stringify({ ...query.value, page: undefined, limit: undefined })
})
const metrics = computed(() => {
  const data = totals.value
  if (!data) return []
  return [
    { key: 'totalSales', icon: 'banknote', tone: 'blue', value: amount(data.totalUsd) },
    { key: 'paid', icon: 'banknote', tone: 'green', value: amount(data.paidUsd) },
    { key: 'credit', icon: 'debt', tone: 'red', value: amount(data.creditUsd) },
    {
      key: 'transactions',
      icon: 'cart',
      tone: 'purple',
      value: new Intl.NumberFormat(settings.intlLocale).format(data.count),
    },
  ] as const
})
async function loadTotals() {
  const current = ++totalsRequest
  totals.value = null
  if (invalidRange.value) return
  try {
    const result = await saleService.summary(JSON.parse(filters.value))
    if (current === totalsRequest) totals.value = result
  } catch {
    // The list shows the error toast; the cards just stay hidden.
  }
}
watch(filters, () => void loadTotals(), { immediate: true })

function view(id: string) {
  // The details window mounts its own receipt: only one may exist when printing.
  printing.value = null
  receiptId.value = id
}
async function print(id: string) {
  try {
    const receipt = saleReceipt(await saleService.get(id))
    if (!receipt) return
    printing.value = receipt
    await nextTick()
    await printReceipt(settings.receiptPaperSize)
  } catch (error: unknown) {
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'salesHistory.loadError'))
  }
}

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await saleService.list(query.value)
    if (current !== request) return
    pager.setMeta(result.meta)
    if (pager.page.value > pager.totalPages.value) {
      pager.goTo(pager.totalPages.value)
      return
    }
    rows.value = result.items
  } catch (error: unknown) {
    if (current !== request) return
    rows.value = []
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'salesHistory.loadError'))
  } finally {
    if (current === request) loading.value = false
  }
}

watch(search, (value, _, onCleanup) => {
  const timer = setTimeout(() => {
    pager.resetToFirstPage()
    pager.search.value = value.trim()
  }, 250)
  onCleanup(() => clearTimeout(timer))
})
watch(period, (value) => {
  if (value !== 'all' && value !== 'custom') range.value = dashboardRange(value as DashboardPeriod)
})
watch([period, range], pager.resetToFirstPage, { flush: 'sync', deep: true })
watch(
  query,
  () => {
    if (invalidRange.value) {
      rows.value = []
      return
    }
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex h-page min-h-[36rem] flex-col gap-4">
    <section
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-white shadow-xs"
    >
      <div v-if="metrics.length" class="grid shrink-0 grid-cols-2 gap-3 p-4 pb-0 lg:grid-cols-4">
        <MetricCard
          v-for="metric in metrics"
          :key="metric.key"
          class="sales-metric"
          :icon="metric.icon"
          :label="t(`salesHistory.totals.${metric.key}`)"
          :value="metric.value"
          :tone="metric.tone"
        />
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('salesHistory.search')"
          :placeholder="t('salesHistory.searchPlaceholder')"
          class="w-full min-w-0 sm:w-72"
        />
        <div class="hidden flex-1 sm:block"></div>
        <template v-if="period === 'custom'">
          <label class="flex items-center gap-2 text-sm text-slate-600"
            >{{ t('reports.from') }}
            <WheelDatePicker
              v-model="range.from"
              :label="t('reports.from')"
              :max="cambodiaToday()"
              data-testid="sales-from"
          /></label>
          <label class="flex items-center gap-2 text-sm text-slate-600"
            >{{ t('reports.to') }}
            <WheelDatePicker
              v-model="range.to"
              :label="t('reports.to')"
              :max="cambodiaToday()"
              data-testid="sales-to"
          /></label>
        </template>
        <BaseSelect
          v-model="period"
          :label="t('dashboard.filterPeriod')"
          hide-label
          icon="calendar"
          class="w-56 font-semibold"
          data-testid="sales-period"
        >
          <option v-for="option in PERIODS" :key="option" :value="option">
            {{ periodLabel(option) }}
          </option>
        </BaseSelect>
        <p v-if="invalidRange" role="alert" class="w-full text-right text-sm text-red-700">
          {{ t('reports.invalidRange') }}
        </p>
      </div>
      <div
        class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300"
      >
        <BaseTable
          :columns="columns"
          :rows="rows"
          :loading="loading"
          row-key="id"
          flush
          fill
          nowrap
          min-width="52rem"
          :empty-text="emptyText"
        >
          <template #cell-receiptNo="{ row }">
            <button
              type="button"
              class="min-h-11 rounded-lg px-2 font-semibold text-brand-700"
              data-testid="sales-receipt"
              @click="view(row.id)"
            >
              {{ row.receiptNo }}
            </button>
          </template>
          <template #cell-createdAt="{ row }">
            <span class="text-slate-600">{{ dateTime(row.createdAt) }}</span>
          </template>
          <template #cell-customer="{ row }">
            <span class="text-slate-700">{{ row.customerName || t('salesHistory.walkIn') }}</span>
          </template>
          <template #cell-cashierName="{ row }">
            <span class="text-slate-700" data-testid="sales-cashier">{{ row.cashierName }}</span>
          </template>
          <template #cell-total="{ row }">
            <span class="font-semibold tabular-nums">{{ amount(row.total) }}</span>
          </template>
          <template #cell-paidAmount="{ row }">
            <span class="tabular-nums">{{ amount(row.paidAmount) }}</span>
          </template>
          <template #cell-creditAmount="{ row }">
            <span class="tabular-nums">{{ amount(row.creditAmount) }}</span>
          </template>
          <template #cell-status="{ row }">
            <SaleStatusBadge :status="saleStatus(row)" />
          </template>
          <template #cell-actions="{ row }">
            <div class="flex justify-end gap-1">
              <BaseIconButton
                icon="eye"
                :label="t('salesHistory.view')"
                :name="row.receiptNo"
                data-testid="sales-view"
                @click="view(row.id)"
              />
              <BaseIconButton
                icon="print"
                :label="t('salesHistory.print')"
                :name="row.receiptNo"
                :hint="row.status === 'VOIDED' ? t('salesHistory.printVoided') : undefined"
                :disabled="row.status === 'VOIDED'"
                data-testid="sales-print"
                @click="print(row.id)"
              />
            </div>
          </template>
        </BaseTable>
      </div>

      <BasePagination
        class="shrink-0"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </section>

    <SaleDetailsModal v-model:id="receiptId" />
    <ReceiptPrint v-if="printing" :receipt="printing" />
  </div>
</template>

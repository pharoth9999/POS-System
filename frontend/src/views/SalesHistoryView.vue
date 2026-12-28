<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import SaleDetailsModal from '@/components/dashboard/SaleDetailsModal.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { saleService } from '@/services/saleService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { SaleSummary, SalesQuery, TableColumn } from '@/types'
import { cambodiaToday, dashboardRange, type DashboardPeriod } from '@/utils/dashboard'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { money as decimal } from '@/utils/money'

/**
 * Sales history (cashier → Sales history): every sale, newest first, paged by the backend
 * (GET /sales). Search is an exact receipt number; the date is a Cambodia calendar day.
 * A row opens its receipt in `SaleDetailsModal` (GET /sales/:id). Read-only.
 */
type Row = SaleSummary & { customer?: never; open?: never }
type StatusKind = 'PAID' | 'CREDIT' | 'VOIDED'

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })
const rows = ref<Row[]>([])
const search = ref('')
const PERIODS = ['all', 'today', 'yesterday', 'week', 'month', 'custom'] as const
type Period = (typeof PERIODS)[number]
const period = ref<Period>('all')
const range = ref(dashboardRange('today'))
const invalidRange = computed(
  () =>
    period.value === 'custom' &&
    (!range.value.from || !range.value.to || range.value.from > range.value.to),
)
const loading = ref(false)
const receiptId = ref<string | null>(null)
let request = 0

const query = computed<SalesQuery>(() => ({
  ...pager.query.value,
  ...(period.value === 'all' ? {} : { from: range.value.from, to: range.value.to }),
}))
const filtered = computed(() => Boolean(search.value.trim() || period.value !== 'all'))
const periodLabel = (option: Period) =>
  option === 'all' ? t('salesHistory.clearDate') : t(`dashboard.periods.${option}`)

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'receiptNo', label: t('members.receiptNo'), class: 'whitespace-nowrap' },
  { key: 'createdAt', label: t('salesHistory.date'), class: 'whitespace-nowrap' },
  { key: 'customer', label: t('salesHistory.customer') },
  { key: 'total', label: t('members.saleTotal'), align: 'right', class: 'whitespace-nowrap' },
  { key: 'paidAmount', label: t('members.paidAmount'), align: 'right', class: 'whitespace-nowrap' },
  {
    key: 'creditAmount',
    label: t('members.creditAmount'),
    align: 'right',
    class: 'whitespace-nowrap',
  },
  { key: 'status', label: '' },
  { key: 'open', label: '', align: 'right' },
])

const STATUS_STYLES: Record<StatusKind, string> = {
  PAID: 'bg-emerald-50 text-emerald-700',
  CREDIT: 'bg-amber-50 text-amber-700',
  VOIDED: 'bg-slate-100 text-slate-600',
}
function statusOf(sale: SaleSummary): StatusKind {
  if (sale.status === 'VOIDED') return 'VOIDED'
  return decimal(sale.creditAmount).gt(0) ? 'CREDIT' : 'PAID'
}

const amount = (value: string) => formatMoney(value, { locale: settings.intlLocale })
const dateTime = (value: string) => formatDate(value, 'datetime', settings.intlLocale)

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
      <div
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4"
      >
        <p class="text-sm text-slate-500" data-testid="sales-count">
          {{ t('common.total') }} • {{ t('salesHistory.count', pager.total.value) }}
        </p>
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
            >{{ t('reports.from')
            }}<input
              v-model="range.from"
              type="date"
              :max="cambodiaToday()"
              data-testid="sales-from"
              class="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
          /></label>
          <label class="flex items-center gap-2 text-sm text-slate-600"
            >{{ t('reports.to')
            }}<input
              v-model="range.to"
              type="date"
              :max="cambodiaToday()"
              data-testid="sales-to"
              class="min-h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"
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
          :empty-text="filtered ? t('salesHistory.emptyFiltered') : t('salesHistory.empty')"
        >
          <template #cell-receiptNo="{ row }">
            <button
              type="button"
              class="min-h-11 rounded-lg px-2 font-semibold text-brand-700 hover:bg-slate-100"
              data-testid="sales-receipt"
              @click="receiptId = row.id"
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
            <span
              class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
              :class="STATUS_STYLES[statusOf(row)]"
            >
              {{ t(`members.saleStatuses.${statusOf(row)}`) }}
            </span>
          </template>
          <template #cell-open="{ row }">
            <BaseButton
              variant="ghost"
              size="sm"
              class="!px-2"
              :aria-label="t('salesHistory.viewFor', { receipt: row.receiptNo })"
              :title="t('salesHistory.view')"
              @click="receiptId = row.id"
            >
              <BaseIcon name="chevron-right" class="size-5 text-slate-500" />
            </BaseButton>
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
  </div>
</template>

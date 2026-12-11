<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BasePagination from '@/components/base/BasePagination.vue'
import BaseSearchInput from '@/components/base/BaseSearchInput.vue'
import BaseSelect from '@/components/base/BaseSelect.vue'
import BaseTable from '@/components/base/BaseTable.vue'
import { usePagination } from '@/composables/usePagination'
import { useToast } from '@/composables/useToast'
import { toApiError } from '@/services/api'
import { stockService } from '@/services/stockService'
import { supplierService } from '@/services/supplierService'
import { useSettingsStore } from '@/stores/settingsStore'
import type { StockInHistoryItem, StockInHistoryQuery, Supplier, TableColumn } from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { formatQuantityGrouped } from '@/utils/quantity'

/**
 * Stock-in history (Stock → History): every purchase and adjustment line, newest first.
 * Paged and filtered by the backend (GET /stock/in-history). Read-only: the ledger can't be edited.
 */
type Row = StockInHistoryItem & { source?: never }

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })
const rows = ref<Row[]>([])
const suppliers = ref<Supplier[]>([])
const search = ref('')
const type = ref<'' | StockInHistoryItem['type']>('')
const supplierId = ref('')
const loading = ref(false)
let request = 0

const query = computed<StockInHistoryQuery>(() => ({
  ...pager.query.value,
  ...(type.value ? { type: type.value } : {}),
  ...(supplierId.value ? { supplierId: supplierId.value } : {}),
}))
const filtered = computed(() => Boolean(search.value || type.value || supplierId.value))

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'createdAt', label: t('stockHistory.date') },
  { key: 'product', label: t('stock.product') },
  { key: 'type', label: t('stockHistory.type') },
  { key: 'quantity', label: t('stock.quantity'), align: 'right' },
  { key: 'unitCost', label: t('stock.unitCost'), align: 'right' },
  { key: 'lineTotal', label: t('stockHistory.lineTotal'), align: 'right' },
  { key: 'source', label: t('stockHistory.source') },
  { key: 'user', label: t('stockHistory.by') },
])

function productName(row: Row) {
  return settings.locale === 'en' ? row.product.nameEn || row.product.nameKm : row.product.nameKm
}
function unitName(row: Row) {
  const unit = row.product.unit
  return unit.abbreviation || (settings.locale === 'en' ? unit.nameEn || unit.nameKm : unit.nameKm)
}
function money(value: string | null) {
  return value === null ? '—' : formatMoney(value, { locale: settings.intlLocale })
}

async function load() {
  const current = ++request
  loading.value = true
  try {
    const result = await stockService.inHistory(query.value)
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
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stockHistory.loadError'))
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
watch([type, supplierId], pager.resetToFirstPage, { flush: 'sync' })
watch(query, () => void load(), { immediate: true })

onMounted(async () => {
  try {
    suppliers.value = await supplierService.active()
  } catch {
    // The supplier filter is optional; the history still loads without it.
  }
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-5">
    <header>
      <RouterLink
        :to="{ name: 'stock' }"
        class="inline-flex min-h-9 items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <span aria-hidden="true">←</span> {{ t('stockHistory.back') }}
      </RouterLink>
      <h1 class="text-2xl font-bold text-slate-900">{{ t('stockHistory.title') }}</h1>
      <p class="mt-1 text-sm text-slate-500">{{ t('stockHistory.subtitle') }}</p>
    </header>

    <section class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <p class="text-sm text-slate-500" data-testid="history-count">{{ t('stockHistory.count', pager.total.value) }}</p>
        <div class="hidden flex-1 sm:block" />
        <BaseSearchInput
          v-model="search"
          :label="t('stockHistory.search')"
          :placeholder="t('stockHistory.searchPlaceholder')"
          class="w-full sm:w-72"
        />
        <BaseSelect v-model="type" :label="t('stockHistory.type')" hide-label class="sm:!w-44">
          <option value="">{{ t('stockHistory.allTypes') }}</option>
          <option value="PURCHASE">{{ t('stock.purchase') }}</option>
          <option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option>
        </BaseSelect>
        <BaseSelect v-model="supplierId" :label="t('stock.supplier')" hide-label class="sm:!w-52">
          <option value="">{{ t('stock.allSuppliers') }}</option>
          <option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">
            {{ supplier.code }} · {{ supplier.name }}
          </option>
        </BaseSelect>
      </div>

      <BaseTable
        :columns="columns"
        :rows="rows"
        :loading="loading"
        row-key="id"
        flush
        fill
        nowrap
        :empty-text="filtered ? t('catalog.emptyFiltered') : t('stockHistory.empty')"
      >
        <template #cell-createdAt="{ row }">
          <span class="text-slate-600">{{ formatDate(row.createdAt, 'datetime', settings.intlLocale) }}</span>
        </template>
        <template #cell-product="{ row }">
          <p class="font-semibold text-slate-900">{{ productName(row) }}</p>
          <p class="text-xs text-slate-500">{{ row.product.code }}</p>
        </template>
        <template #cell-type="{ row }">
          <span
            class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
            :class="row.type === 'PURCHASE' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700'"
          >
            {{ t(row.type === 'PURCHASE' ? 'stock.purchase' : 'stock.adjustment') }}
          </span>
        </template>
        <template #cell-quantity="{ row }">
          <span class="font-bold text-emerald-700 tabular-nums">+{{ formatQuantityGrouped(row.quantity, settings.intlLocale) }}</span>
          <span class="ml-1 text-xs text-slate-500">{{ unitName(row) }}</span>
        </template>
        <template #cell-unitCost="{ row }"><span class="tabular-nums">{{ money(row.unitCost) }}</span></template>
        <template #cell-lineTotal="{ row }"><span class="font-semibold tabular-nums">{{ money(row.lineTotal) }}</span></template>
        <template #cell-source="{ row }">
          <template v-if="row.supplier">
            <p class="text-slate-900">{{ row.supplier.name }}</p>
            <p class="text-xs text-slate-500">{{ row.supplier.code }}</p>
          </template>
          <span v-else-if="row.reason" class="text-slate-700">{{ row.reason }}</span>
          <span v-else class="text-slate-400">—</span>
        </template>
        <template #cell-user="{ row }">
          <span class="text-slate-700">{{ row.user?.fullName ?? t('stockHistory.system') }}</span>
        </template>
      </BaseTable>

      <BasePagination
        class="shrink-0 border-t border-slate-100"
        :page="pager.page.value"
        :total-pages="pager.totalPages.value"
        :total="pager.total.value"
        :limit="pager.limit.value"
        :disabled="loading"
        @update:page="pager.goTo"
        @update:limit="pager.setLimit"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseButton from '@/components/base/BaseButton.vue'
import BaseIcon from '@/components/base/BaseIcon.vue'
import BaseModal from '@/components/base/BaseModal.vue'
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
import type {
  StockInHistoryDetail,
  StockInHistoryEntry,
  StockInHistoryLine,
  StockInHistoryProduct,
  StockInHistoryQuery,
  Supplier,
  TableColumn,
} from '@/types'
import { formatDate } from '@/utils/formatDate'
import { formatMoney } from '@/utils/formatMoney'
import { formatQuantityGrouped, unitLabel } from '@/utils/quantity'

/**
 * Stock-in history (Stock → History): one row per purchase or adjustment, newest first.
 * The chevron (or the product count) opens a drawer with every product line of that stock in.
 * Paged and filtered by the backend (GET /stock/in-history, GET /stock/in-history/:id). Read-only.
 */
type Row = StockInHistoryEntry & { source?: never; open?: never }

const { t } = useI18n()
const toast = useToast()
const settings = useSettingsStore()
const pager = usePagination({ limit: 20 })
const rows = ref<Row[]>([])
const suppliers = ref<Supplier[]>([])
const search = ref('')
const type = ref<'' | StockInHistoryEntry['type']>('')
const supplierId = ref('')
const loading = ref(false)
let request = 0

/** The stock in shown in the drawer; `detail` arrives after its lines load. */
const selected = ref<Row | null>(null)
const detail = ref<StockInHistoryDetail | null>(null)
const detailLoading = ref(false)
const drawerOpen = computed({
  get: () => selected.value !== null,
  set: (open: boolean) => {
    if (!open) selected.value = null
  },
})

const query = computed<StockInHistoryQuery>(() => ({
  ...pager.query.value,
  ...(type.value ? { type: type.value } : {}),
  ...(supplierId.value ? { supplierId: supplierId.value } : {}),
}))
const filtered = computed(() => Boolean(search.value || type.value || supplierId.value))

const columns = computed<TableColumn<Row>[]>(() => [
  { key: 'createdAt', label: t('stockHistory.date') },
  { key: 'type', label: t('stockHistory.type') },
  { key: 'source', label: t('stockHistory.source') },
  { key: 'products', label: t('stockHistory.products') },
  { key: 'totalCost', label: t('stockHistory.totalCost'), align: 'right' },
  { key: 'user', label: t('stockHistory.by') },
  { key: 'open', label: '', align: 'right' },
])
const lineColumns = computed<TableColumn<StockInHistoryLine>[]>(() => [
  { key: 'product', label: t('stock.product') },
  { key: 'quantity', label: t('stock.quantity'), align: 'right' },
  { key: 'unitCost', label: t('stock.unitCost'), align: 'right' },
  { key: 'lineTotal', label: t('stockHistory.lineTotal'), align: 'right' },
])

function productName(product: StockInHistoryProduct) {
  return settings.locale === 'en' ? product.nameEn || product.nameKm : product.nameKm
}
const unitName = (line: StockInHistoryLine) => unitLabel(line.product.unit, settings.locale)
function preview(row: Row) {
  const names = row.products.map(productName).join(', ')
  const rest = row.lineCount - row.products.length
  return rest > 0 ? `${names} ${t('stockHistory.more', { count: rest })}` : names
}
const money = (value: string) => formatMoney(value, { locale: settings.intlLocale })
const dateTime = (value: string) => formatDate(value, 'datetime', settings.intlLocale)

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

async function openEntry(row: Row) {
  selected.value = row
  detail.value = null
  detailLoading.value = true
  try {
    const result = await stockService.inHistoryEntry(row.id)
    if (selected.value?.id === row.id) detail.value = result
  } catch (error: unknown) {
    if (selected.value?.id !== row.id) return
    selected.value = null
    toast.error(t(toApiError(error).isNetworkError ? 'errors.network' : 'stockHistory.entryLoadError'))
  } finally {
    if (selected.value === null || selected.value.id === row.id) detailLoading.value = false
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
  <div class="flex h-full min-h-0 min-w-0 flex-col gap-3 sm:gap-5">
    <header>
      <RouterLink
        :to="{ name: 'stock' }"
        class="inline-flex min-h-9 items-center gap-1 text-sm text-slate-500 hover:text-slate-800"
      >
        <BaseIcon name="arrow-right" class="inline size-3.5 rotate-180 align-[-0.125em]" /> {{ t('stockHistory.back') }}
      </RouterLink>
      <h1 class="text-2xl font-bold text-slate-900">{{ t('stockHistory.title') }}</h1>
      <p class="mt-1 text-sm text-slate-500">{{ t('stockHistory.subtitle') }}</p>
    </header>

    <section class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-300 p-4">
        <p class="text-sm text-slate-500" data-testid="history-count">{{ t('stockHistory.count', pager.total.value) }}</p>
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-3 p-4">
        <BaseSearchInput
          v-model="search"
          :label="t('stockHistory.search')"
          :placeholder="t('stockHistory.searchPlaceholder')"
          class="w-full min-w-0 sm:w-72"
        />
        <div class="hidden flex-1 sm:block"></div>
        <BaseSelect v-model="type" :label="t('stockHistory.type')" hide-label class="w-full sm:!w-44">
          <option value="">{{ t('stockHistory.allTypes') }}</option>
          <option value="PURCHASE">{{ t('stock.purchase') }}</option>
          <option value="ADJUSTMENT">{{ t('stock.adjustment') }}</option>
        </BaseSelect>
        <BaseSelect v-model="supplierId" :label="t('stock.supplier')" hide-label class="w-full sm:!w-52">
          <option value="">{{ t('stock.allSuppliers') }}</option>
          <option v-for="supplier in suppliers" :key="supplier.id" :value="supplier.id">
            {{ supplier.code }} · {{ supplier.name }}
          </option>
        </BaseSelect>

      </div>
      <div class="mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-300">
      <BaseTable
        :columns="columns"
        :rows="rows"
        :loading="loading"
        row-key="id"
        flush
        fill
        nowrap
        min-width="60rem"
        :empty-text="filtered ? t('catalog.emptyFiltered') : t('stockHistory.empty')"
      >
        <template #cell-createdAt="{ row }">
          <span class="text-slate-600">{{ dateTime(row.createdAt) }}</span>
        </template>
        <template #cell-type="{ row }">
          <span
            class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
            :class="row.type === 'PURCHASE' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700'"
          >
            {{ t(row.type === 'PURCHASE' ? 'stock.purchase' : 'stock.adjustment') }}
          </span>
        </template>
        <template #cell-source="{ row }">
          <template v-if="row.supplier">
            <p class="text-slate-900">{{ row.supplier.name }}</p>
            <p class="text-xs text-slate-500">{{ row.supplier.code }}</p>
          </template>
          <span v-else-if="row.reason" class="text-slate-700">{{ row.reason }}</span>
          <span v-else class="text-slate-400">—</span>
        </template>
        <template #cell-products="{ row }">
          <button
            type="button"
            class="min-h-11 max-w-72 rounded-lg px-2 text-left hover:bg-slate-100"
            data-testid="history-products"
            @click="openEntry(row)"
          >
            <span class="block font-semibold text-brand-700">{{ t('stockHistory.productCount', row.lineCount) }}</span>
            <span class="block truncate text-xs text-slate-500">{{ preview(row) }}</span>
          </button>
        </template>
        <template #cell-totalCost="{ row }">
          <span class="font-semibold tabular-nums">{{ money(row.totalCost) }}</span>
        </template>
        <template #cell-user="{ row }">
          <span class="text-slate-700">{{ row.user?.fullName ?? t('stockHistory.system') }}</span>
        </template>
        <template #cell-open="{ row }">
          <BaseButton
            variant="ghost"
            size="sm"
            class="!px-2"
            :aria-label="t('stockHistory.viewFor', { date: dateTime(row.createdAt) })"
            :title="t('stockHistory.view')"
            data-testid="history-open"
            @click="openEntry(row)"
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

    <BaseModal
      v-model:open="drawerOpen"
      placement="right"
      :title="selected ? t('stockHistory.detailTitle', { date: dateTime(selected.createdAt) }) : ''"
    >
      <template v-if="selected" #title-extra>
        <span
          class="inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium"
          :class="selected.type === 'PURCHASE' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700'"
        >
          {{ t(selected.type === 'PURCHASE' ? 'stock.purchase' : 'stock.adjustment') }}
        </span>
      </template>

      <div v-if="selected" class="space-y-4" data-testid="history-detail">
        <dl class="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
          <div>
            <dt class="text-slate-500">{{ selected.supplier ? t('stock.supplier') : t('stock.reason') }}</dt>
            <dd class="font-medium text-slate-900">
              <template v-if="selected.supplier">{{ selected.supplier.name }} <span class="text-slate-500">· {{ selected.supplier.code }}</span></template>
              <template v-else>{{ selected.reason ?? '—' }}</template>
            </dd>
          </div>
          <div>
            <dt class="text-slate-500">{{ t('stockHistory.by') }}</dt>
            <dd class="font-medium text-slate-900">{{ selected.user?.fullName ?? t('stockHistory.system') }}</dd>
          </div>
        </dl>

        <BaseTable
          :columns="lineColumns"
          :rows="detail?.lines ?? []"
          :loading="detailLoading"
          row-key="id"
        >
          <template #cell-product="{ row }">
            <p class="font-semibold text-slate-900">{{ productName(row.product) }}</p>
            <p class="text-xs text-slate-500">{{ row.product.code }}</p>
          </template>
          <template #cell-quantity="{ row }">
            <span class="font-bold text-emerald-700 tabular-nums">+{{ formatQuantityGrouped(row.quantity, settings.intlLocale) }}</span>
            <span class="ml-1 text-xs text-slate-500">{{ unitName(row) }}</span>
          </template>
          <template #cell-unitCost="{ row }"><span class="tabular-nums">{{ money(row.unitCost) }}</span></template>
          <template #cell-lineTotal="{ row }"><span class="font-semibold tabular-nums">{{ money(row.lineTotal) }}</span></template>
        </BaseTable>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-between gap-3">
          <p v-if="selected" class="text-base">
            <span class="text-slate-500">{{ t('stockHistory.totalCost') }}</span>
            <strong class="ml-2 text-slate-900 tabular-nums" data-testid="history-detail-total">{{ money(selected.totalCost) }}</strong>
          </p>
          <BaseButton variant="secondary" @click="drawerOpen = false">{{ t('common.close') }}</BaseButton>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
